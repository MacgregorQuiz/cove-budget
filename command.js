// One search box for everything in the plan. It reads only what is already open.
(() => {
  'use strict';
  const box = document.querySelector('.palette');
  let options = [], at = 0;
  const go = (label, page, icon, words = '') => ({label, act: 'nav', val: page, icon: icon || page, words, group: 'Go to'});
  const run = (label, act, icon, words = '', val = '') => ({label, act, val, icon, words, group: 'Do'});
  const pages = () => [
    go('Overview', 'Overview', '', 'home dashboard'), go('Needs a look', 'Review', 'tick', 'review check duplicates uncategorized'),
    ...['Transactions', 'Budgets', 'Goals', 'Insights', 'Deals', 'Rewards', 'Progress', 'Planning', 'Wealth', 'Weekly', 'Forecast', 'Income', 'Inbox'].map(p => go(p, p)),
    go('Receipts', 'Receipts', 'Bills', 'amazon orders')
  ];
  const actions = () => [
    run('Add a purchase', 'add', 'plus', 'transaction expense new'), run('Can I afford it?', 'ciTry', 'Shopping', 'test a purchase buy'),
    run('Import statements', 'import', 'upload', 'bank csv amex td'), run('Add a savings goal', 'goal', 'Goals', 'new trip'),
    run('Log savings', 'progressLog', 'savings', 'contribution goal'), run('Edit budgets', 'budgets', 'edit', 'limits'),
    run('Update cash and bills', 'paydayEdit', 'calendar', 'payday balance'), run(hidden ? 'Show amounts' : 'Hide amounts', 'hide', hidden ? 'eye' : 'hide', 'privacy'),
    run('Choose what Overview shows', 'deskEdit', 'adjust', 'customize'), run('Plan and backups', 'plan', 'lock', 'export save sync'),
    ...(handle ? [run('Lock now', 'lock', 'lock')] : [])
  ];
  // Prefer names that start with the words typed, then words inside them.
  function score(item, text) {
    const label = item.label.toLowerCase(), all = label + ' ' + (item.words || '');
    if (label === text) return 5;
    if (label.startsWith(text)) return 4;
    if (label.split(/[\s&-]+/).some(w => w.startsWith(text))) return 3;
    return text.split(/\s+/).every(w => all.includes(w)) ? 1 : 0;
  }
  const best = (list, text, n) => list.map(item => ({item, s: score(item, text)})).filter(x => x.s)
    .sort((a, b) => b.s - a.s || (b.item.weight || 0) - (a.item.weight || 0)).slice(0, n).map(x => x.item);
  // "coffee 4.50" becomes a ready-to-save purchase. Nothing is added here.
  function quick(text) {
    const m = /^(.*?\p{L}.*?)\s+\$?(\d{1,6}(?:\.\d{1,2})?)$/u.exec(text.trim());
    if (!m || /[:<>]/.test(m[1]) || !Number(m[2])) return null;
    const known = state.transactions.filter(t => Ledger.merchant(t).toLowerCase() === m[1].toLowerCase());
    const latest = known.sort((a, b) => b.date.localeCompare(a.date))[0];
    const description = latest ? Ledger.merchant(latest) : m[1].replace(/^\p{L}/u, c => c.toUpperCase());
    const guess = Importer.categorize(description, Number(m[2]));
    return {description, amount: Number(m[2]), category: latest?.category || (cats.includes(guess) ? guess : 'Other'), account: latest?.account || ''};
  }
  function find(text) {
    text = text.trim().toLowerCase();
    if (!text) {
      const waiting = Ledger.count();
      const lead = pages().slice(0, 4).map(p => p.val === 'Review' && waiting ? {...p, note: waiting + ' waiting'} : p);
      return [...actions().slice(0, 4), ...lead];
    }
    const draft = quick(text), places = new Map();
    for (const t of state.transactions) {
      const name = Ledger.merchant(t);
      places.set(name, (places.get(name) || 0) + 1);
    }
    const merchants = [...places].map(([name, n]) => ({label: name, act: 'ledgerMerchant', val: name, icon: 'pin', weight: n, note: n + (n === 1 ? ' entry' : ' entries'), group: 'Places'}));
    const categories = expenses.map(c => ({label: c, act: 'detail', val: c, icon: c, note: 'Category', group: 'Categories'}));
    const query = Ledger.parseQuery(text);
    const rows = state.transactions.filter(t => Ledger.matches(t, query)).sort((a, b) => b.date.localeCompare(a.date));
    return [
      ...(draft ? [{label: `Add ${draft.description} · ${money(draft.amount, true)}`, act: 'quickAdd', val: JSON.stringify(draft), icon: 'plus', note: draft.category, group: 'Quick add'}] : []),
      ...best(merchants, text, 4), ...best(categories, text, 3), ...best(actions(), text, 4), ...best(pages(), text, 4),
      ...rows.slice(0, 5).map(t => ({label: t.description, act: 'edit', val: t.id, icon: t.category, note: dateLabel(t.date), end: hidden ? '••••' : (t.amount < 0 ? '+' : '') + money(Math.abs(t.amount), true), group: 'Purchases'})),
      ...(rows.length > 5 ? [{label: `See all ${rows.length} matches`, act: 'searchAll', val: text, icon: 'search', group: 'Purchases'}] : [])
    ];
  }
  function draw() {
    let group = '';
    $('#paletteList').innerHTML = options.map((o, i) => `${o.group !== group ? `<div class="palGroup" role="presentation">${group = o.group}</div>` : ''}
      <div role="option" id="pal${i}" class="palItem" data-act="${o.act}" data-val="${esc(o.val)}" aria-selected="${i === at}">
      <i class="palIcon">${ic(o.icon, 17)}</i><span class="grow">${esc(o.label)}</span>${o.note ? `<small>${esc(o.note)}</small>` : ''}${o.end ? `<b>${esc(o.end)}</b>` : ''}</div>`).join('') ||
      '<p class="palNone">Nothing matches. Try a place, a category or an amount like >100.</p>';
    mark();
  }
  function mark() {
    for (const el of box.querySelectorAll('.palItem')) el.setAttribute('aria-selected', el.id === 'pal' + at);
    const input = $('#paletteInput');
    if (options.length) input.setAttribute('aria-activedescendant', 'pal' + at);
    else input.removeAttribute('aria-activedescendant');
    box.querySelector('[aria-selected=true]')?.scrollIntoView({block: 'nearest'});
  }
  function open() {
    if (demo || dialog.open || box.open) return;
    box.innerHTML = `<div class="palSearch">${ic('search', 20)}<input id="paletteInput" type="text" role="combobox" aria-expanded="true" aria-controls="paletteList" aria-label="Search Fiorino" placeholder="Search, or try “coffee 4.50”" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go">
      <button type="button" class="plain palClose" aria-label="Close search">${ic('close', 18)}</button></div>
      <div id="paletteList" role="listbox" aria-label="Results"></div>`;
    options = find('');
    at = 0;
    draw();
    box.showModal();
    const input = $('#paletteInput');
    input.focus();
    input.oninput = () => { options = find(input.value); at = 0; draw(); };
    input.onkeydown = e => {
      const move = {ArrowDown: 1, ArrowUp: -1}[e.key];
      if (move && options.length) { e.preventDefault(); at = (at + move + options.length) % options.length; mark(); }
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('#pal' + at)?.click(); }
    };
    box.querySelector('.palClose').onclick = () => box.close();
  }
  // Close before the shared click handler opens a page or another dialog.
  box.addEventListener('click', e => { if (e.target === box || e.target.closest('.palItem')) box.close(); });
  // This event arrives late. Leave the results alone if search has reopened.
  box.addEventListener('close', () => { if (box.open) return; $('#paletteList')?.replaceChildren?.(); options = []; });
  document.addEventListener('keydown', e => {
    const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(e.target?.tagName);
    if (((e.metaKey || e.ctrlKey) && e.key?.toLowerCase() === 'k') || (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey)) {
      if (demo || dialog.open) return;
      e.preventDefault();
      box.open ? box.close() : open();
    }
  });
  globalThis.Command = {open, find, quick};
})();
