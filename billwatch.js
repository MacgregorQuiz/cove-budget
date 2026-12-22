// Review individual billing events only. The account and merchant together identify a series.
(() => {
  'use strict';
  const blank = () => ({ custom: [], dismissed: [] });
  function validate(value = blank()) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid subscription watchlist.');
    const settings = blank();
    for (const field of Object.keys(settings)) {
      const list = value[field] ?? [];
      if (!Array.isArray(list) || list.length > 1000 ||
          list.some(x => typeof x !== 'string' || !x.length || x.length > 16000)) {
        throw Error('Invalid subscription watchlist.');
      }
      settings[field] = [...new Set(list)];
    }
    return settings;
  }
  const excludeCategories = new Set(['Income', 'Transfers', 'Investments', 'Housing']);
  const excludeNames = /\b(?:interest|fees?|mortgage|loans?|rent|loyer|condo|line of credit|credit card payment|e transfer|debt|payment received|hydro|utilities|utility|energy|enbridge|electricity|electric|power|water|gas bill|property tax|property management|bank charge|finance charge|overdraft)\b/;
  const known = /\b(?:subscriptions?|monthly (?:plan|dues|membership)|membership dues|gym membership|netflix|spotify|disney plus|disneyplus|prime video|amazon prime|crave|youtube (?:music|premium)|apple com bill|apple (?:music|tv|one)|icloud|dropbox|adobe|microsoft 365|google (?:one|workspace)|chatgpt|openai|claude|anthropic|canva|notion|tradingview|the wall street journal|the new york times|audible|fit ?(?:4|for) ?less|good ?life|ymca|anytime fitness|planet fitness|equinox|la fitness|peloton|duolingo|strava|playstation plus|xbox game pass|nintendo switch online)\b/;
  const textKey = name => name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/\+/g, ' plus ').replace(/[^a-z0-9]+/g, ' ').trim();
  const monthNo = date => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));
  const dayNo = date => Number(date.slice(-2));
  const validDate = date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
    && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
  const cents = r => Math.round(r.amount * 100);
  const signalled = (a, b) => b - a >= 50 && (b - a) * 100 >= a * 2;

  function series(transactions, asOfDate, settings, includeChoices = false) {
    if (!validDate(asOfDate)) throw Error('Choose a valid subscription review date.');
    const { custom, dismissed } = validate(settings);
    const watched = new Set(custom), hidden = new Set(dismissed);
    const groups = new Map(), latest = new Map();
    for (const row of transactions) {
      if (row.date > asOfDate || !validDate(row.date) || !row.account) continue;
      if ((latest.get(row.account) || '') < row.date) latest.set(row.account, row.date);
      if (!row.description || excludeCategories.has(row.category) || !Number.isSafeInteger(cents(row)) || !cents(row)) continue;
      const name = globalThis.Drivers.merchant(row.description), key = textKey(name);
      if (!key || excludeNames.test(key)) continue;
      const id = JSON.stringify([row.account, key]), manual = watched.has(id), automatic = known.test(key);
      if (!includeChoices && !manual && !automatic) continue;
      if (!groups.has(id)) groups.set(id, { id, name, account: row.account, automatic, manual, rows: [] });
      groups.get(id).rows.push(row);
    }

    const tracked = [], alerts = [], choices = [];
    for (const group of groups.values()) {
      const { name, account, rows, id, manual, automatic } = group;
      if (!manual && !automatic) {
        if (rows.some(r => cents(r) > 0)) choices.push(group);
        continue;
      }
      rows.sort((a,b) => b.date.localeCompare(a.date));
      const recent = rows[0], counts = new Map();
      for (const r of rows) {
        const month = monthNo(r.date);
        counts.set(month, (counts.get(month) || 0) + 1);
      }
      // A double posting, credit or gap stops comparison. Comparing one price to a
      // monthly sum would confuse more purchases with a subscription price rise.
      const step = rows[1] ? monthNo(recent.date) - monthNo(rows[1].date) : 0;
      const cadence = step === 1 ? 'monthly' : step === 12 ? 'annual' : null;
      const run = [];
      if (cadence) for (const r of rows) {
        if (counts.get(monthNo(r.date)) !== 1 || cents(r) <= 0 ||
            monthNo(recent.date) - monthNo(r.date) !== run.length * step ||
            Math.abs(dayNo(recent.date) - dayNo(r.date)) > 4) break;
        run.push(r);
      }
      // The last available account activity may itself be old. Always show the actual dates.
      const stale = (Date.parse(latest.get(account)) - Date.parse(recent.date)) / 86400000 > (step === 12 ? 400 : 62);
      if (run.length < 2 || stale) {
        if (manual) tracked.push({ ...group, cadence: null, recent });
        continue;
      }
      const item = { ...group, recent, cadence, run };
      tracked.push(item);
      // A repeated higher charge is the same alert. Stable identifiers survive
      // plan import, which intentionally reassigns all transaction IDs.
      let i = 0;
      while (i + 1 < run.length && cents(run[i+1]) === cents(run[0])) i++;
      if (i + 1 === run.length) continue;
      const previous = run[i+1], current = run[i];
      const a = cents(previous), b = cents(current);
      if (!signalled(a, b)) continue;
      // If an older charge is available, require a stable prior price. A
      // sequence of variable charges provides poor evidence of a new rate.
      if (run[i+2] && cents(run[i+2]) !== a) continue;
      const alertId = JSON.stringify([id, cadence, current.date, a, b]);
      item.alert = {
        id: alertId, name, merchant: name, account, cadence,
        date: current.date, previousDate: previous.date,
        previous: a/100, current: b/100, change: (b-a)/100, rows: run
      };
      item.dismissed = hidden.has(alertId);
      if (!item.dismissed) alerts.push(item.alert);
    }
    const order = (a,b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name);
    alerts.sort(order);
    tracked.sort((a,b) => b.recent.date.localeCompare(a.recent.date) || a.name.localeCompare(b.name));
    choices.sort((a,b) => a.name.localeCompare(b.name) || a.account.localeCompare(b.account));
    return { alerts, tracked, choices };
  }

  const detect = (transactions, asOfDate, settings) => series(transactions, asOfDate, settings).alerts;
  const families = [
    ['Cloud storage', /\b(?:icloud|dropbox|google one)\b/],
    ['Video streaming', /\b(?:netflix|disney plus|disneyplus|prime video|crave|apple tv)\b/],
    ['Music streaming', /\b(?:spotify|apple music|youtube music)\b/],
    ['AI tools', /\b(?:chatgpt|openai|claude ai|anthropic)\b|^claude$/]
  ];
  // Only extrapolate one interval. A missed renewal may indicate cancellation.
  function upcoming(tracked, date) {
    const groups = new Map(), items = [];
    for (const item of tracked) {
      if (!item.cadence) continue;
      const [year,month,day] = item.recent.date.split('-').map(Number);
      const next = month-1+(item.cadence==='annual'?12:1);
      const last = new Date(Date.UTC(year,next+1,0)).getUTCDate();
      const due = new Date(Date.UTC(year,next,Math.min(day,last))).toISOString().slice(0,10);
      if (due < date) continue;
      const key = textKey(item.name);
      const family = families.find(([,pattern])=>pattern.test(key))?.[0];
      const group = family || key;
      const entry = { ...item, due, annual: cents(item.recent)*(item.cadence==='annual'?1:12)/100 };
      if (!groups.has(group)) groups.set(group,{ name:family||item.name, items:[] });
      groups.get(group).items.push(entry);
      items.push(entry);
    }
    const overlaps = [...groups.values()].filter(g=>g.items.length>1);
    const soon = items.filter(x=>Date.parse(x.due)-Date.parse(date)<=90*86400000)
      .sort((a,b)=>a.due.localeCompare(b.due));
    return { soon, overlaps, annual:items.filter(x=>x.cadence==='annual').sort((a,b)=>a.due.localeCompare(b.due)) };
  }
  function renewalView(tracked) {
    const {soon,overlaps}=upcoming(tracked,today);
    if (!soon.length&&!overlaps.length) return '';
    const itemLink=x=>btn('billwatchItem',`<span class="grow"><strong>${esc(x.name)}</strong>
      <small>${esc(x.account)} · ${x.cadence} · expected ${dateLabel(x.due)}</small></span>
      <span class="bwAmount"><b>${money(x.recent.amount,true)}</b><small>${money(x.annual,true)}/yr</small></span>${ic('right',16)}`,'','plain bwRow',x.id);
    return `${overlaps.map(g=>`<details open><summary>Possible overlap · ${esc(g.name)}</summary>
      <p>Check whether you still need each plan. Similar charges can cover different services or household members.</p>
      ${g.items.map(itemLink).join('')}</details>`).join('')}
      ${soon.length?`<details ${overlaps.length?'':'open'}><summary>Next renewals within 90 days (${soon.length})</summary>
      ${soon.map(itemLink).join('')}</details>`:''}
      <p>Dates and yearly costs assume the last charge repeats on schedule. Only the next payment per plan is listed. Confirm dates and cancellation terms with the provider. These estimates don’t add costs to Forecast.</p>`;
  }
  const scan = includeChoices => series(state.transactions, today, state.billwatch, includeChoices);
  function summary() {
    const alerts = scan().alerts;
    if (!alerts.length) return '';
    const a = alerts[0];
    return btn('billwatchReview', `${badge('Bills','#ba6938')}<span class="grow"><strong>${alerts.length===1?'Possible subscription increase':alerts.length+' possible subscription increases'}</strong><small>${esc(a.name)} · ${delta(a.change,true)} on ${dateLabel(a.date)}</small></span>${ic('right',16)}`, '', 'bwBanner', a.id);
  }
  function billRow(x) {
    const a = x.alert, active = a && !x.dismissed;
    const period = x.cadence ? (x.cadence==='annual'?'Annual':'Monthly') : 'Waiting for a match';
    const label = active ? 'Possible increase' : x.dismissed ? 'Reviewed' : period;
    return btn('billwatchItem', `<span class="grow"><strong>${esc(x.name)}</strong><small>${esc(x.account)} · ${dateLabel(x.recent.date)}</small></span><span class="bwAmount"><b>${active?delta(a.change,true):money(x.recent.amount,true)}</b><small>${label}</small></span>${ic('right',16)}`, '', 'plain bwRow'+(active?' bwRaised':''), x.id);
  }
  function view() {
    const { alerts, tracked } = scan();
    const raised = tracked.filter(x=>x.alert&&!x.dismissed);
    const rest = tracked.filter(x=>!x.alert||x.dismissed);
    return `<section class="section bwPanel" id="billwatch">
    <div class="row"><h2>Subscription watch</h2>${btn('billwatchAdd','Watch a merchant','plus','link')}</div>
    <p>${alerts.length?'Check the price changes below against your renewals.':'No unreviewed increases detected in your recorded charges.'} Fiorino checks new imports and edits automatically.</p>
    ${raised.map(billRow).join('')}
    ${renewalView(tracked)}
    ${rest.length?`<details><summary>Tracked bills and reviewed changes (${rest.length})</summary>${rest.map(billRow).join('')}</details>`:''}
    <details><summary>How matching works</summary><p>Fiorino checks familiar subscription names and merchants you choose. It compares a single monthly or annual charge on the same account within four days of the usual billing date. A rise must be at least $0.50 and 2%. Multiple charges, credits or gaps can block a match. Taxes, exchange rates and plan changes can also raise a bill.</p><p>Records end at your last import or edit. Check the date before assuming a subscription is active. Open a reviewed bill to restore an alert.</p></details>
    </section>`;
  }
  function showItem(item) {
    const a = item.alert;
    const heading = a ? `<div class="bwCompare"><span>${money(a.previous,true)}<small>${dateLabel(a.previousDate)}</small></span>${ic('arrow')}<span>${money(a.current,true)}<small>${dateLabel(a.date)}</small></span><b>${delta(a.change,true)}</b></div>
      <p>${a.cadence==='monthly'?`If the new price repeats for 12 months, the difference would be ${money(a.change*12,true)}.`:`If the annual price holds, the next renewal would cost ${money(a.change,true)} more than the old rate.`} Check the invoice for taxes, exchange rates, plan changes or the end of a promotion.</p>` : '';
    const explanation = item.cadence ? `${item.run.length} comparable ${item.cadence} charges${item.run.length===2?' · Only two observations. Verify the billing schedule.':''}` : 'Waiting for comparable monthly or annual charges. Check for missing months, refunds or extra charges.';
    const controls = [
      item.manual?btn('billwatchRemove','Stop watching','','link',item.id):'',
      a?btn('billwatchToggle',item.dismissed?'Restore alert':'Mark reviewed','','primary',item.id):''
    ].join('');
    modal(item.name, `<small>${esc(item.account)} · ${explanation}</small>${heading}
      ${controls?`<div class="actions bwActions">${controls}</div><small>Watch settings only affect alerts. They never change your subscription.</small>`:''}
      ${table(item.run||item.rows)}`, null, true);
  }
  function addWatch() {
    const { choices } = scan(true);
    if (!choices.length) return modal('Watch a merchant','<p>No additional merchants are available yet. Add a purchase or import activity from another service.</p>');
    modal('Watch a merchant', `<p>Choose a subscription that Fiorino missed. Only select a service with regular monthly or annual charges. This adds the merchant on the chosen account.</p>
      <label>Merchant and account${select('watchChoice',choices.map((g,i)=>[String(i),g.name+' · '+g.account]),'0','Merchant and account')}</label>${submit('Watch merchant')}`, v=>{
      const item = choices[Number(v.watchChoice)];
      if (!item) throw Error('Choose a merchant.');
      if (state.billwatch.custom.length>=1000) throw Error('Remove an existing watch before adding another.');
      state.billwatch.custom.push(item.id);
      save('Merchant added to subscription watch');
    });
  }
  function act(action, val) {
    if (action==='billwatchAdd') return addWatch();
    const item = scan().tracked.find(g=>action==='billwatchReview'?g.alert?.id===val:g.id===val);
    if (!item) return;
    if (action==='billwatchRemove' && item.manual) {
      state.billwatch.custom = state.billwatch.custom.filter(x=>x!==item.id);
      return save('Merchant removed from subscription watch');
    }
    if (action==='billwatchToggle' && item.alert) {
      const list = state.billwatch.dismissed.filter(x=>x!==item.alert.id);
      if (!item.dismissed) list.push(item.alert.id);
      state.billwatch.dismissed = list.slice(-1000);
      return save(item.dismissed?'Alert restored':'Price change reviewed');
    }
    showItem(item);
  }
  const renewals = (transactions, date, settings) => upcoming(series(transactions,date,settings).tracked,date);
  globalThis.BillWatch = { blank, validate, detect, renewals, view, summary, act };
})();
