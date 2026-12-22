// Things worth a look, quick fixes with undo, saved views and the story of each
// place you spend. Everything is computed from recorded transactions. Suggestions never apply themselves.
(() => {
  'use strict';
  const cents = n => Math.round(n * 100);
  const fmt = n => money(n, true);
  const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
  const transferLike = t => /e-?\s?transfer|e-?tfr|\bxfer\b/i.test(t.description);

  // Names are normalized with several patterns. Remember them per description.
  const names = new Map();
  function merchant(t) {
    if (!names.has(t.description)) {
      if (names.size > 20000) names.clear();
      names.set(t.description, Drivers.merchant(t.description));
    }
    return names.get(t.description);
  }

  /* Search. Words narrow the list. A few tokens add rules:
     >100  <20  $52  52.35  is:review  is:refund  is:income  merchant:"Uber Eats" */
  const flagsKnown = ['review', 'refund', 'income'];
  function parseQuery(text) {
    const out = {words: [], tests: [], flags: [], merchant: ''};
    for (const [token, quoted] of String(text || '').matchAll(/merchant:"([^"]*)"|\S+/gi)) {
      const flag = /^is:(\w+)$/i.exec(token)?.[1].toLowerCase();
      const compare = /^(>=|<=|>|<)\$?(\d[\d,]*(?:\.\d{1,2})?)$/.exec(token);
      const amount = /^\$?(\d[\d,]*\.\d\d)$/.exec(token) || /^\$(\d[\d,]*)$/.exec(token);
      const value = m => cents(Number(m.replace(/,/g, '')));
      if (quoted !== undefined) out.merchant = quoted.toLowerCase();
      else if (flagsKnown.includes(flag)) out.flags.push(flag);
      else if (compare) {
        const limit = value(compare[2]);
        out.tests.push({'>': n => n > limit, '<': n => n < limit, '>=': n => n >= limit, '<=': n => n <= limit}[compare[1]]);
      }
      else if (amount) {
        const exact = value(amount[1]), whole = !amount[1].includes('.');
        out.tests.push(n => whole ? Math.floor(n / 100) * 100 === exact : n === exact);
      }
      else out.words.push(token.toLowerCase());
    }
    return out;
  }
  function matches(t, query) {
    if (query.merchant && merchant(t).toLowerCase() !== query.merchant) return false;
    const size = Math.abs(cents(t.amount));
    if (!query.tests.every(test => test(size))) return false;
    for (const flag of query.flags) {
      if (flag === 'review' && !Audit.needsReview(t)) return false;
      if (flag === 'refund' && !(t.amount < 0 && expenses.includes(t.category))) return false;
      if (flag === 'income' && t.category !== 'Income') return false;
    }
    if (!query.words.length) return true;
    const text = [t.description, t.sourceLabel, merchant(t), t.category, t.account, t.date].join(' ').toLowerCase();
    return query.words.every(word => text.includes(word));
  }

  /* Suggestions and the review queue */
  function byMerchant(rows) {
    const map = new Map();
    for (const t of rows) {
      const name = merchant(t);
      if (!map.has(name)) map.set(name, []);
      map.get(name).push(t);
    }
    return map;
  }
  function suggest(rows, history, rules) {
    const t = rows[0], name = merchant(t);
    const rule = rules.find(r => r.name === name);
    if (rule) return {category: rule.category, why: 'You set this for them', sure: true};
    // An e-transfer label says who or how, not what it was for.
    if (!rows.some(transferLike)) {
      const known = history.filter(r => !rows.includes(r) && !Audit.needsReview(r) && r.amount < 0 === t.amount < 0);
      const counts = new Map();
      for (const r of known) counts.set(r.category, (counts.get(r.category) || 0) + 1);
      const [best, n] = [...counts].sort((a, b) => b[1] - a[1])[0] || [];
      if (best && n >= 2 && n / known.length >= .8)
        return {category: best, why: n === known.length ? `It’s always been ${best} before` : `It was ${best} ${n} of the last ${known.length} times`, sure: true};
    }
    if (rows.every(r => r.category === t.category) && t.category !== 'Other')
      return {category: t.category, why: 'Best guess from your bank’s label', sure: false};
    return null;
  }
  const median = list => {
    const v = list.slice().sort((a, b) => a - b), i = v.length >> 1;
    return v.length % 2 ? v[i] : (v[i - 1] + v[i]) / 2;
  };
  const daysBefore = (day, n) => new Date(Date.parse(day) - n * 86400000).toISOString().slice(0, 10);

  function queue(s, day) {
    const items = [], posted = s.transactions.filter(t => t.date <= day), groups = byMerchant(posted);
    for (const [name, history] of groups) {
      const open = history.filter(Audit.needsReview);
      // One decision covers a merchant. Transfers and noted entries stay separate.
      const single = open.filter(t => transferLike(t) || t.review), shared = open.filter(t => !single.includes(t));
      for (const rows of [...single.map(t => [t]), ...(shared.length ? [shared] : [])]) {
        rows.sort((a, b) => b.date.localeCompare(a.date));
        items.push({kind: 'category', id: 'c:' + rows[0].id, name, rows, note: rows[0].review || '', hint: suggest(rows, history, s.rules)});
      }
      const recent = daysBefore(day, 60);
      for (const t of history) {
        if (t.date < recent || t.confirmed || t.amount <= 0 || !expenses.includes(t.category) || Audit.needsReview(t) || transferLike(t)) continue;
        const earlier = history.filter(r => r.date < t.date && r.amount > 0 && r.category === t.category).map(r => r.amount);
        if (earlier.length < 5) continue;
        const usual = median(earlier);
        if (t.amount >= usual * 2.5 && t.amount - usual >= 40)
          items.push({kind: 'unusual', id: 'u:' + t.id, name, rows: [t], usual, times: t.amount / usual});
      }
    }
    // Identical small fares on one day are normal. They stay under Check records.
    const window = daysBefore(day, 90);
    for (const rows of Audit.repeats(posted.filter(t => t.date >= window && Math.abs(t.amount) >= 10)))
      items.push({kind: 'repeat', id: 'r:' + rows[0].id, name: merchant(rows[0]), rows});
    const rank = {repeat: 0, unusual: 1, category: 2};
    return items.sort((a, b) => rank[a.kind] - rank[b.kind] || b.rows[0].date.localeCompare(a.rows[0].date) || a.name.localeCompare(b.name));
  }

  /* Reversible edits. Undo compares each entry with the version it wrote, so
     later edits or a device sync are never rolled back by accident. */
  let last = null;
  const locate = (s, id) => {
    for (const list of ['transactions', 'excluded']) {
      const index = s[list].findIndex(t => t.id === id);
      if (index >= 0) return {list, index, json: JSON.stringify(s[list][index])};
    }
    return null;
  };
  function track(s, ids, change) {
    const unique = [...new Set(ids)], before = unique.map(id => locate(s, id)), rules = JSON.stringify(s.rules);
    change();
    return {rules: [rules, JSON.stringify(s.rules)], rows: unique.map((id, i) => ({id, before: before[i], after: locate(s, id)}))};
  }
  function revert(s, record) {
    let restored = 0, kept = 0;
    // Reinsert in the original order so earlier positions stay valid.
    const rows = record.rows.slice().sort((a, b) => (a.before?.index ?? 0) - (b.before?.index ?? 0));
    for (const {id, before, after} of rows) {
      const now = locate(s, id);
      if (!before || now?.json !== after?.json || now?.list !== after?.list) { kept++; continue; }
      if (now) {
        if (now.list === before.list) { s[now.list][now.index] = JSON.parse(before.json); restored++; continue; }
        s[now.list].splice(now.index, 1);
      }
      s[before.list].splice(before.index, 0, JSON.parse(before.json));
      restored++;
    }
    if (record.rules[0] !== record.rules[1] && JSON.stringify(s.rules) === record.rules[1]) s.rules = JSON.parse(record.rules[0]);
    return {restored, kept};
  }
  function commit(message, ids, change, background = false) {
    last = track(state, ids, change);
    save(message, background, {act: 'ledgerUndo', label: 'Undo'});
  }
  function undo() {
    if (!last) return;
    const {restored, kept} = revert(state, last);
    last = null;
    if (!restored) return toast('Nothing to undo. These entries changed since.');
    save('Undone' + (kept ? ` · ${plural(kept, 'newer edit')} kept` : ''));
  }

  function setCategory(s, ids, category, always) {
    if (!cats.includes(category)) throw Error('Choose a category.');
    const chosen = new Set(ids), rows = s.transactions.filter(t => chosen.has(t.id));
    if (category === 'Income' && rows.some(t => t.amount > 0)) throw Error('Income is money in. Open the entry to change its direction first.');
    if (!expenses.includes(category) && rows.some(t => t.fundId)) throw Error('Clear the annual fund link on this entry first.');
    const merchants = new Set(always ? rows.map(merchant) : []);
    for (const t of s.transactions) {
      // The same scope as the rule in the transaction editor.
      const related = merchants.has(merchant(t)) && expenses.includes(t.category) && expenses.includes(category);
      if (!chosen.has(t.id) && !related) continue;
      t.category = category;
      t.confirmed = true;
      delete t.review;
    }
    for (const name of merchants) s.rules = [...s.rules.filter(r => r.name !== name), {name, category}];
  }
  const affected = (ids, always) => {
    const chosen = new Set(ids);
    if (!always) return ids;
    const merchants = new Set(state.transactions.filter(t => chosen.has(t.id)).map(merchant));
    return state.transactions.filter(t => chosen.has(t.id) || merchants.has(merchant(t))).map(t => t.id);
  };

  /* Category picker, shared by the list, the bulk bar and the queue */
  let picking = [];
  function pick(ids) {
    picking = ids.filter(id => state.transactions.some(t => t.id === id));
    const rows = state.transactions.filter(t => picking.includes(t.id));
    if (!rows.length) return;
    const merchants = [...new Set(rows.map(merchant))], now = new Set(rows.map(t => t.category));
    const label = merchants.length === 1 ? merchants[0] : merchants.length + ' places';
    modal('Choose a category', `<div class="pickHead"><strong>${esc(label)}</strong><small>${plural(rows.length, 'transaction')} · ${fmt(sum(rows))}</small></div>
      <div class="pickGrid">${cats.map(c => btn('ledgerSet', badge(c) + `<span>${c}</span>`, '', 'pickTile' + (now.size === 1 && now.has(c) ? ' active' : ''), c)).join('')}</div>
      ${rows.some(transferLike) ? '<p>E-transfers can cover different things, so Fiorino won’t make a rule from this one.</p>' :
        `<label class="check"><input type="checkbox" id="pickAlways">Always use it for ${esc(label)}, including other charges already recorded</label>`}`);
  }

  /* Transactions list */
  const selected = new Set();
  let rowsShown = [];
  const chosen = () => rowsShown.filter(t => selected.has(t.id));
  const dayName = d => d === today ? 'Today' : d === daysBefore(today, 1) ? 'Yesterday' :
    new Date(d + 'T12:00').toLocaleDateString('en-CA', {weekday: 'short', month: 'short', day: 'numeric', ...(d.slice(0, 4) === current.slice(0, 4) ? {} : {year: 'numeric'})});
  function row(t, linked) {
    const on = selected.has(t.id);
    return `<div class="tx lgRow${on ? ' chosen' : ''}" data-row="${esc(t.id)}">
      <button type="button" class="plain lgPick" data-act="ledgerPick" data-val="${esc(t.id)}" aria-pressed="${on}" aria-label="Select ${esc(t.description)}, ${fmt(t.amount)}">${badge(t.category)}<i class="lgTick">${ic('tick', 18)}</i></button>
      <button type="button" class="plain lgMain" data-act="edit" data-val="${esc(t.id)}"><span><strong>${esc(t.description)}</strong>${linked?.has(t) ? Receipts.hint(linked.get(t)) : ''}
        <small>${esc(t.account)}${t.date > today ? ' · Future' : ''}${Audit.needsReview(t) ? ' · <em>Review</em>' : ''}</small></span></button>
      ${btn('ledgerCategory', esc(t.category) + ic('chev', 13), '', 'chip', t.id)}
      <button type="button" class="plain value ${t.amount < 0 ? 'good' : ''}" data-act="edit" data-val="${esc(t.id)}">${t.amount < 0 ? '+' : ''}${fmt(Math.abs(t.amount))}</button></div>`;
  }
  function list(rows, limit) {
    rowsShown = rows;
    if (!rows.length) return `<div class="lgEmpty">${ic('search', 26)}<strong>No matching transactions</strong><p>Try fewer words, another date range or clear the filters.</p>${filtering() ? btn('ledgerClear', 'Clear filters', 'close') : ''}</div>`;
    const linked = state.receipts?.length ? Receipts.link(state.transactions, state.receipts) : null;
    const days = new Map(), totals = new Map();
    for (const t of rows) if (expenses.includes(t.category)) totals.set(t.date, (totals.get(t.date) || 0) + cents(t.amount));
    for (const t of [...rows].sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit)) {
      if (!days.has(t.date)) days.set(t.date, []);
      days.get(t.date).push(t);
    }
    return `<div class="txs lgList">${[...days].map(([day, items]) => `<div class="lgDay"><h3><span>${dayName(day)}</span>${totals.has(day) ? `<span>${fmt(totals.get(day) / 100)}</span>` : ''}</h3>
      ${items.map(t => row(t, linked)).join('')}</div>`).join('')}</div>`;
  }
  function strip(rows) {
    const all = rows.length > 0 && rows.every(t => selected.has(t.id));
    const spent = sum(rows.filter(t => t.date <= today && expenses.includes(t.category)));
    return `<div class="row strip"><span>${plural(rows.length, 'transaction')}</span><span class="inline">
      ${rows.length ? btn('ledgerAll', all ? 'Clear selection' : 'Select all', '', 'link') : ''}
      <strong>${fmt(spent)} spent</strong></span></div>`;
  }
  function bulkBar() {
    const rows = chosen();
    if (!rows.length) return '';
    return `<div class="bulkBar" role="toolbar" aria-label="Edit selected transactions">
      <span><strong>${rows.length} selected</strong><small>${fmt(sum(rows))}</small></span>
      ${btn('ledgerBulk', 'Change category', 'edit', 'primary')}
      ${rows.some(Audit.needsReview) ? btn('ledgerReviewed', 'Looks right', 'tick') : ''}
      ${btn('ledgerDelete', 'Delete', 'close', 'bulkDelete')}
      ${iconBtn('ledgerNone', 'close', 'Clear selection')}</div>`;
  }
  // Update in place. Rebuilding a long list would lose focus and scroll.
  function repaint() {
    for (const el of document.querySelectorAll('.lgRow')) {
      const on = selected.has(el.dataset.row);
      el.classList.toggle('chosen', on);
      el.querySelector('.lgPick').setAttribute('aria-pressed', on);
    }
    const stripEl = $('.strip'), bar = $('#bulk');
    if (stripEl) stripEl.outerHTML = strip(rowsShown);
    if (bar) {
      const had = !!bar.innerHTML;
      bar.innerHTML = bulkBar();
      bar.classList.toggle('steady', had && !!bar.innerHTML);
    }
  }

  /* Saved views are search settings only. They hold no transactions. */
  const viewLimit = 20;
  const periods = ['month', 'all', 'yearReview', 'review'];
  const blank = () => [];
  function validate(value) {
    if (value === undefined) return blank();
    const text = (v, max) => typeof v === 'string' && v.length <= max;
    const ids = new Set();
    if (!Array.isArray(value) || value.length > viewLimit) throw Error('Check your saved transaction views.');
    return value.map(v => {
      if (!v || !Progress.validId(v.id) || ids.has(v.id) || !text(v.name, 40) || !v.name.trim() || !text(v.q, 200) ||
          !text(v.account, 600) || !(v.category === '' || cats.includes(v.category)) || !periods.includes(v.period))
        throw Error('Check your saved transaction views.');
      ids.add(v.id);
      return {id: v.id, name: v.name.trim(), q: v.q, account: v.account, category: v.category, period: v.period};
    });
  }
  const presets = [
    {id: 'review', name: 'Unsorted', q: 'is:review'}, {id: 'large', name: 'Over $100', q: '>100'},
    {id: 'refund', name: 'Refunds', q: 'is:refund'}, {id: 'income', name: 'Income', q: 'is:income'}
  ].map(v => ({account: '', category: '', period: 'month', ...v}));
  const same = v => v.q === q.trim() && v.account === account && v.category === filter && v.period === period;
  const filtering = () => !!(q.trim() || account || filter || period !== 'month');
  function chips() {
    const saved = state.views, known = [...presets, ...saved].find(same);
    return `<div class="viewChips" role="group" aria-label="Transaction views">
      <button type="button" data-act="ledgerClear" aria-pressed="${!filtering()}">All</button>
      ${[...presets, ...saved].map(v => `<button type="button" data-act="ledgerView" data-val="${esc(v.id)}" aria-pressed="${same(v)}">${esc(v.name)}</button>`).join('')}
      ${filtering() && !known ? btn('ledgerSave', 'Save view', 'plus', 'link') : ''}
      ${saved.includes(known) ? btn('ledgerForget', 'Remove view', 'close', 'link', known.id) : ''}</div>`;
  }
  // Typing keeps focus in the search box, so only the chips and list change.
  function typed() {
    const el = $('.viewChips');
    if (el) el.outerHTML = chips();
    const bar = $('#bulk');
    if (bar) bar.innerHTML = bulkBar();
  }
  function useView(v) {
    ({q, account, period} = v);
    filter = v.category;
    selected.clear();
    viewCount = 100;
    render();
  }
  function saveView() {
    if (state.views.length >= viewLimit) return toast('Remove a saved view first. Fiorino keeps up to ' + viewLimit + '.');
    modal('Save this view', `<p>Keeps your search and filters with your plan. Matching purchases update as you import.</p>
      ${field('name', 'View name', filter || '', 'text', 'required maxlength="40" placeholder="e.g. Big dining charges"')}${submit('Save view')}`, v => {
      if (!v.name.trim()) throw Error('Enter a name.');
      state.views = validate([...state.views, {id: uid(), name: v.name, q: q.trim(), account, category: filter, period}]);
      save('View saved');
    });
  }

  /* Merchant profile */
  function profile(rows, day, monthNow) {
    const spend = rows.filter(t => t.date <= day && expenses.includes(t.category));
    const months = Array.from({length: 12}, (_, i) => add(monthNow, i - 11));
    const totals = new Map(months.map(m => [m, {cents: 0, count: 0}]));
    for (const t of spend) {
      const cell = totals.get(t.date.slice(0, 7));
      if (cell) { cell.cents += cents(t.amount); if (t.amount > 0) cell.count++; }
    }
    const year = spend.filter(t => t.date.slice(0, 7) >= months[0]), buys = year.filter(t => t.amount > 0);
    const counts = new Map();
    for (const t of rows) counts.set(t.category, (counts.get(t.category) || 0) + 1);
    return {
      months: months.map(m => ({month: m, total: totals.get(m).cents / 100, count: totals.get(m).count})),
      total: sum(year), count: buys.length, average: buys.length ? cents(sum(buys) / buys.length) / 100 : 0,
      first: rows.map(t => t.date).sort()[0], category: [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] || 'Other',
      accounts: [...new Set(rows.map(t => t.account))].sort()
    };
  }
  function story(p) {
    const active = p.months.filter(m => m.count), before = p.months.slice(0, -1).filter(m => m.count), now = p.months.at(-1);
    const visits = p.count / active.length;
    const often = visits >= 1.5 ? `about ${Math.round(visits)} times a month` : active.length > 2 ? 'about once a month' : 'now and then';
    const usual = before.length ? sum(before, 'total') / before.length : 0;
    const month = !now.count ? ' Nothing yet this month.' : usual > 0 ? ` You’re at ${fmt(now.total)} this month. A typical month is ${fmt(usual)}.` : '';
    return `${often[0].toUpperCase() + often.slice(1)}, around ${fmt(p.average)} each time.${month}`;
  }
  function openMerchant(name) {
    const rows = state.transactions.filter(t => merchant(t) === name);
    if (!rows.length) return;
    const p = profile(rows, today, current), rule = state.rules.find(r => r.name === name);
    const peak = Math.max(...p.months.map(m => m.total), 0), top = p.months.findLast(m => m.total === peak);
    const amount = n => hidden ? '••••' : fmt(n);
    modal(name, `<div class="mcHead">${badge(p.category)}<div><strong>${p.category}</strong><small>${esc(p.accounts.join(' · '))} · since ${mName(p.first.slice(0, 7), true)}</small></div></div>
      <div class="stats">${stat('Last 12 months', amount(p.total))}${stat('Purchases', p.count)}${stat('Each time', p.count ? amount(p.average) : '—')}</div>
      ${peak > 0 && !hidden ? `<div class="mcChart" role="img" aria-label="Net spending by month. Highest ${mName(top.month)}, ${fmt(peak)}.">${p.months.map((m, i) =>
        `<span class="mcCol${m.month === current ? ' now' : ''}${i > 7 ? ' end' : ''}"><i style="height:${Math.max(0, m.total) / peak * 100}%">${m === top ? `<b>${fmt(peak)}</b>` : ''}</i>
        <span class="mcTip"><small>${mName(m.month, true)}</small><strong>${fmt(m.total)}</strong><small>${plural(m.count, 'purchase')}</small></span></span>`).join('')}</div>
      <div class="mcAxis" aria-hidden="true"><small>${mName(p.months[0].month, true)}</small><small>${mName(current, true)} so far</small></div>` : ''}
      ${p.count && !hidden ? `<p class="mcStory">${story(p)}</p>` : ''}
      <div class="mcRule"><span class="grow">${rule ? `Always counted as <b>${esc(rule.category)}</b>` : `Usually counted as <b>${p.category}</b>`}</span>${rule ? btn('ledgerUnrule', 'Stop', '', 'link', name) :
        rows.some(transferLike) ? '' : btn('ledgerRule', 'Always use one category', 'plus', 'link', name)}</div>
      ${hidden ? '' : table(rows, 6)}
      <div class="actions">${btn('ledgerRows', `See all ${plural(rows.length, 'transaction')}`, 'Transactions', 'primary', name)}</div>`, null, true);
  }

  /* Review page */
  const count = () => demo ? 0 : queue(state, today).length;
  let items = [];
  const kinds = {repeat: ['Were you charged twice?', 'Transactions'], unusual: ['Bigger than usual', 'up'], category: ['What was this for?', 'edit']};
  function card(item, i) {
    const {kind, rows, name, hint} = item, t = rows[0];
    const detail = kind === 'repeat' ? `${rows.length} identical charges on ${dateLabel(t.date)} · ${esc(t.account)}` :
      kind === 'unusual' ? `You usually spend about ${fmt(item.usual)} here · ${dateLabel(t.date)}` :
      item.note ? esc(item.note) : rows.length > 1 ? `${rows.length} charges, latest ${dateLabel(t.date)}` : `${dateLabel(t.date)} · ${esc(t.account)}`;
    const actions = kind === 'repeat' ? btn('ledgerKeep', 'Both are real', 'tick', 'primary', i) + btn('ledgerExclude', 'Remove one', '', '', i) :
      kind === 'unusual' ? btn('ledgerOkay', 'Looks right', 'tick', 'primary', i) + btn('edit', 'Fix it', '', '', t.id) :
      hint ? btn('ledgerAccept', 'It’s ' + hint.category, 'tick', 'primary', i) + btn('ledgerChoose', 'Something else', '', '', i) : btn('ledgerChoose', 'Choose', 'edit', 'primary', i);
    return `<article class="rqCard rq-${kind}" aria-label="${kinds[kind][0]}: ${esc(name)}">
      ${badge(hint?.category || t.category)}
      <div class="grow"><span class="rqKind">${ic(kinds[kind][1], 13)}${kinds[kind][0]}</span>
        ${btn('ledgerMerchant', esc(name), '', 'plain rqName', name)}<small>${detail}</small>
        ${hint ? `<small class="rqWhy">${hint.why}</small>` : ''}
        ${rows.length > 1 ? `<details><summary>Show entries</summary>${table(rows)}</details>` : ''}</div>
      <div class="rqSide"><b class="${t.amount < 0 ? 'good' : ''}">${fmt(kind === 'repeat' ? t.amount : sum(rows))}</b><div class="rqActions">${actions}</div></div></article>`;
  }
  let reviewLimit = 25;
  function review() {
    items = queue(state, today);
    const sure = items.filter(i => i.hint?.sure), held = state.inbox.held.length;
    const incoming = held ? `<div class="rqHeld">${ic('Inbox')}<span class="grow"><strong>${plural(held, 'new bank item')}</strong><small>Not in your totals until you say yes</small></span>${link('Open Inbox', 'Inbox')}</div>` : '';
    if (!items.length) return `${incoming}<section class="rqDone"><span class="rqCheck">${ic('tick', 34)}</span><h2>You’re all caught up</h2>
      <p>Mystery purchases, double charges and anything bigger than usual will show up here.</p>${link('Back to Overview', 'Overview')}</section>`;
    return `${incoming}<div class="rqTop"><div><strong>${plural(items.length, 'thing')} to look at</strong><small>A quick tidy keeps your budget honest. Nothing changes until you tap.</small></div>
        ${sure.length > 1 ? btn('ledgerAcceptAll', `Accept all ${sure.length} guesses`, 'tick') : ''}</div>
      <div class="rqList">${items.slice(0, reviewLimit).map(card).join('')}</div>
      ${items.length > reviewLimit ? btn('ledgerMoreReview', 'Show more', 'chev', 'link') : ''}`;
  }
  // Rebuilding the page drops focus. Return it to the card that moved up.
  function settle(index) {
    const cards = document.querySelectorAll('.rqCard');
    cards[Math.min(index, cards.length - 1)]?.querySelector('.rqActions button')?.focus({preventScroll: true});
  }

  function act(a, v) {
    if (a === 'ledgerUndo') return undo();
    if (a === 'ledgerPick') { selected.has(v) ? selected.delete(v) : selected.add(v); return repaint(); }
    if (a === 'ledgerAll') {
      const all = rowsShown.every(t => selected.has(t.id));
      selected.clear();
      if (!all) for (const t of rowsShown) selected.add(t.id);
      return repaint();
    }
    if (a === 'ledgerNone') { selected.clear(); return repaint(); }
    if (a === 'ledgerBulk') return pick(chosen().map(t => t.id));
    if (a === 'ledgerCategory') return pick([v]);
    if (a === 'ledgerSet') {
      const always = !!$('#pickAlways')?.checked, ids = picking;
      try {
        // Check first so a refused change leaves the list untouched.
        setCategory(structuredClone({transactions: state.transactions, rules: state.rules}), ids, v, always);
      } catch (err) { dialog.querySelector('.error').textContent = err.message; return; }
      selected.clear();
      return commit((ids.length > 1 ? ids.length + ' purchases' : 'Purchase') + ' moved to ' + v, affected(ids, always), () => setCategory(state, ids, v, always));
    }
    if (a === 'ledgerReviewed') {
      const rows = chosen().filter(Audit.needsReview);
      selected.clear();
      return commit(plural(rows.length, 'item') + ' checked', rows.map(t => t.id), () => { for (const t of rows) { t.confirmed = true; delete t.review; } });
    }
    if (a === 'ledgerDelete') {
      const rows = chosen();
      return modal(`Delete ${plural(rows.length, 'transaction')}?`, `<p>${fmt(sum(rows))} will leave your plan. You can undo right after.</p>${submit('Delete', btn('close', 'Cancel'))}`, () => {
        const ids = new Set(rows.map(t => t.id));
        selected.clear();
        commit(plural(ids.size, 'transaction') + ' deleted', [...ids], () => { state.transactions = state.transactions.filter(t => !ids.has(t.id)); });
      });
    }
    if (a === 'ledgerClear') return useView({q: '', account: '', category: '', period: 'month'});
    if (a === 'ledgerView') { const view = [...presets, ...state.views].find(x => x.id === v); return view && useView(view); }
    if (a === 'ledgerSave') return saveView();
    if (a === 'ledgerForget') { state.views = state.views.filter(x => x.id !== v); return save('View removed'); }
    if (a === 'ledgerMerchant') return openMerchant(v);
    if (a === 'ledgerRows') { dialog.close(); navigate('Transactions'); return useView({q: `merchant:"${v.replace(/"/g, '')}"`, account: '', category: '', period: 'all'}); }
    if (a === 'ledgerRule') {
      const rows = state.transactions.filter(t => merchant(t) === v).sort((x, y) => y.date.localeCompare(x.date));
      if (!rows.length) return;
      pick([rows[0].id]);
      const always = $('#pickAlways');
      if (always) always.checked = true;
      return;
    }
    if (a === 'ledgerUnrule') return commit('Rule removed', [], () => { state.rules = state.rules.filter(r => r.name !== v); });
    if (a === 'ledgerMoreReview') { reviewLimit += 25; return render(); }
    if (a === 'ledgerAcceptAll') {
      const ready = items.filter(i => i.hint?.sure);
      return modal(`Accept these ${ready.length} guesses?`, `<div class="rqPreview">${ready.map(i => `<div class="auditLine"><span class="grow">${esc(i.name)}<small>${plural(i.rows.length, 'charge')} · ${i.hint.why}</small></span><b>${i.hint.category}</b></div>`).join('')}</div>
        ${submit('Accept all', btn('close', 'Cancel'))}`, () => {
        commit(ready.length + ' sorted', ready.flatMap(i => i.rows.map(t => t.id)), () => { for (const i of ready) setCategory(state, i.rows.map(t => t.id), i.hint.category, false); });
      });
    }
    const item = items[+v];
    if (!item) return;
    const ids = item.rows.map(t => t.id);
    if (a === 'ledgerChoose') return pick(ids);
    if (a === 'ledgerAccept') commit(item.name + ' · ' + item.hint.category, ids, () => setCategory(state, ids, item.hint.category, false));
    if (a === 'ledgerOkay') commit(item.name + ' marked as expected', ids, () => { for (const t of state.transactions) if (ids.includes(t.id)) t.confirmed = true; });
    if (a === 'ledgerKeep') commit('Both kept', ids, () => { for (const t of state.transactions) if (ids.includes(t.id)) t.separate = true; });
    if (a === 'ledgerExclude') commit('Removed the duplicate', ids, () => Audit.move(state, ids.at(-1), false));
    settle(+v);
  }
  // One entry removed from its editor gets the same Undo as a bulk delete.
  const remove = id => commit('Transaction deleted', [id], () => { state.transactions = state.transactions.filter(t => t.id !== id); });
  globalThis.Ledger = {blank, validate, parseQuery, matches, suggest, queue, track, revert, setCategory, profile, merchant, count, list, strip, bulkBar, chips, typed, review, act, remove, reset: () => selected.clear()};
})();
