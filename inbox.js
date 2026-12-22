// Shared with the write-only receiver. parse() depends only on standard JS.
// Local matching and ledger changes run only in an unlocked Fiorino plan.
(() => {
  'use strict';
  const check = (condition, message) => { if (!condition) throw Error(message); };
  const day = 86400000;
  const validDate = value => typeof value === 'string' && /^20\d\d-\d\d-\d\d$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  const within = (date, end, days) => validDate(date) && date <= end && Date.parse(end) - Date.parse(date) <= days * day;
  const cents = n => Math.round(n * 100);
  const dollars = n => Number.isFinite(n) && Math.abs(n) <= 999999999.99 && cents(n) / 100 === n;
  const list = (a, max) => Array.isArray(a) && a.length <= max;
  const tidy = s => s.trim().replace(/ +/g, ' ');
  const key = s => tidy(s.normalize('NFKC')).toLowerCase();
  const validName = s => typeof s === 'string' && s.length >= 2 && s.length <= 60
    && /^(?:td|amex|american express)(?:[ -][a-z]+)*(?:[ -]\d{1,4})?$/i.test(s);
  const merchant = s => typeof s === 'string' && s.length <= 120 && !!s.trim()
    && !/[\p{C}<>@]|https?:|www\.|(?:\p{N}[\s.()-]*){7}|\b(?:password|passcode|otp|cvv|cvc|pin|security code|account number)\b/iu.test(s.normalize('NFKC'));
  const types = ['purchase', 'refund', 'payment', 'transfer', 'deposit'];
  const categories = ['Housing','Social','Groceries','Dining','Shopping','Transport','Travel','Health','Bills',
    'Entertainment','Education','Other','Income','Investments','Transfers'];
  function shape(value, required, optional = []) {
    check(value && typeof value === 'object' && !Array.isArray(value)
      && required.every(k => Object.hasOwn(value, k))
      && Object.keys(value).every(k => required.includes(k) || optional.includes(k)),
    'Check the required fields and remove all other fields.');
  }
  function parse(value, today) {
    shape(value, ['asOf', 'currency', 'accounts']);
    check(validDate(today) && within(value.asOf, today, 31), 'Use a valid report date from the last 31 days or today.');
    check(value.currency === 'CAD', 'Only Canadian-dollar reports are supported.');
    check(list(value.accounts, 16) && value.accounts.length, 'Send between 1 and 16 accounts.');
    const names = new Set();
    let count = 0;
    const accounts = Array.from(value.accounts, a => {
      shape(a, ['name', 'balance', 'transactions']);
      check(validName(a.name) && !names.has(key(a.name)), 'Use distinct TD or Amex nicknames without account numbers.');
      names.add(key(a.name));
      check(a.balance === null || dollars(a.balance), 'Use a CAD balance to the cent, or null if unavailable.');
      check(list(a.transactions, 200) && (count += a.transactions.length) <= 200, 'Send at most 200 entries in a report.');
      const transactions = Array.from(a.transactions, t => {
        shape(t, ['date','description','amount','type','status'], ['flag']);
        check(within(t.date, value.asOf, 14), 'Use a transaction date within 14 days before the report or on the report date.');
        check(merchant(t.description), 'Use only a short merchant label. Omit links, identifiers and private details.');
        check(dollars(t.amount) && t.amount > 0, 'Use positive CAD amounts with up to two decimals.');
        check(types.includes(t.type) && ['posted','pending'].includes(t.status), 'Check the transaction type and posting status.');
        if (Object.hasOwn(t, 'flag')) check(['unusual','duplicate'].includes(t.flag), 'Use an unusual or duplicate flag.');
        return {date:t.date, description:tidy(t.description), amount:t.amount, type:t.type, status:t.status,
          ...(t.flag ? {flag:t.flag} : {})};
      });
      return {name:a.name, balance:a.balance, transactions};
    });
    return {asOf:value.asOf, currency:'CAD', accounts};
  }

  const blank = () => ({aliases:[], balances:[], held:[], seen:[]});
  const label = s => typeof s === 'string' && s.length <= 600 && !!s.trim();
  const validHash = h => typeof h === 'string' && /^[a-f0-9]{64}$/.test(h);
  const saved = ok => check(ok, 'Check the saved inbox and account mappings.');
  function validate(value) {
    if (value === undefined) return blank();
    saved(value && list(value.aliases, 64) && list(value.balances, 64)
      && list(value.held, 1500) && list(value.seen, 12000));
    const names = new Set(), accounts = new Set(), snapshots = new Set(), ids = new Set();
    const aliases = Array.from(value.aliases, a => {
      saved(validName(a?.name) && label(a.account) && !names.has(key(a.name)) && !accounts.has(key(a.account)));
      names.add(key(a.name));
      accounts.add(key(a.account));
      return {name:a.name, account:a.account};
    });
    const balances = Array.from(value.balances, b => {
      saved(validName(b?.name) && label(b.account) && validDate(b.date) && dollars(b.balance) && !snapshots.has(key(b.name)));
      snapshots.add(key(b.name));
      return {name:b.name, account:b.account, date:b.date, balance:b.balance};
    });
    const held = Array.from(value.held, item => {
      const r = item?.row;
      saved(validHash(item?.id) && !ids.has(item.id) && label(item.reason) && validDate(r?.date) && label(r.account)
        && merchant(r.description) && dollars(r.amount) && !!r.amount && categories.includes(r.category));
      ids.add(item.id);
      return {id:item.id, reason:item.reason, row:{id:item.id, account:r.account, date:r.date, description:r.description,
        amount:r.amount, category:r.category, sourceLabel:r.description, imported:true}};
    });
    const seen = Array.from(value.seen, t => {
      saved(validHash(t?.id) && validDate(t.date));
      return {id:t.id, date:t.date};
    });
    return {aliases, balances, held, seen};
  }
  function unmapped(state, payload) {
    const known = new Set((state.inbox?.aliases || []).map(a => key(a.name)));
    return payload.accounts.map(a => a.name).filter(name => !known.has(key(name)));
  }

  // Number repeated purchases within a report so a resend is idempotent without
  // assuming two identical purchases are necessarily the same transaction.
  async function identify(name, t, counts) {
    const amount = ['refund','deposit','payment'].includes(t.type) ? -t.amount : t.amount;
    const base = JSON.stringify([key(name), t.date, key(t.description), cents(amount)]);
    const ordinal = (counts.get(base) || 0) + 1;
    counts.set(base, ordinal);
    const bytes = new TextEncoder().encode('cove-inbox-1|' + base + '|' + ordinal);
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const id = Array.from(hash, b => b.toString(16).padStart(2, '0')).join('');
    return {name, t, amount, base, id};
  }
  function classify(t, amount, rules) {
    if (t.type === 'payment' || t.type === 'transfer') return 'Transfers';
    const inferred = Importer.categorize(t.description, amount);
    if (t.type === 'deposit') return inferred === 'Income' ? 'Income' : 'Transfers';
    if (['Transfers','Investments','Income'].includes(inferred)) return inferred;
    const label = Drivers.merchant(t.description);
    return rules.find(r => r.name === label && categories.includes(r.category))?.category || inferred;
  }
  function possible(a, b) {
    const sameDay = a.date === b.date || a.date === b.postedDate || a.date === b.sourceDate;
    const sameAmount = cents(a.amount) === cents(b.amount);
    if (!sameDay && !sameAmount) return false;
    const sameAccount = key(a.account) === key(b.account);
    if (sameDay && sameAccount && sameAmount) return true;
    if (Math.sign(a.amount) !== Math.sign(b.amount) || (!sameAccount && !sameAmount)) return false;
    if (!sameDay && (!sameAccount || Math.abs(Date.parse(a.date) - Date.parse(b.date)) > 7 * day)) return false;
    const name = key(Drivers.merchant(a.description));
    return [b.description, b.sourceLabel].some(s => s && key(Drivers.merchant(s)) === name);
  }
  async function merge(state, value, today) {
    const payload = parse(value, today);
    const counts = new Map(), jobs = [];
    const result = {added:0, skipped:0, pending:0, held:0};
    for (const a of payload.accounts) for (const t of a.transactions) {
      if (t.status === 'pending') result.pending++;
      else jobs.push(identify(a.name, t, counts));
    }
    const posted = await Promise.all(jobs);
    // Read the latest ledger after hashing. No partial changes on failure, even
    // if two deliveries are being processed concurrently.
    const box = validate(state.inbox);
    check(!unmapped(state, payload).length, 'Match every nickname to a Fiorino account before importing.');
    const mapping = new Map(box.aliases.map(a => [key(a.name), a.account]));
    const snapshots = new Map(box.balances.map(b => [key(b.name), b]));
    for (const a of payload.accounts) {
      const name = key(a.name);
      if (a.balance !== null && (!snapshots.has(name) || snapshots.get(name).date < payload.asOf)) {
        snapshots.set(name, {name:a.name, account:mapping.get(name), date:payload.asOf, balance:a.balance});
      }
    }
    box.balances = [...snapshots.values()];
    // Older receipts cannot be replayed since the parser bounds both dates.
    box.seen = box.seen.filter(r => within(r.date, today, 45));
    const seen = new Set([...box.seen, ...box.held].map(t => t.id));
    const ledger = [...state.transactions, ...(state.excluded || [])];
    // Reserve any previous matches before skipping a known receipt. If one
    // identical purchase becomes two, the second still deserves a decision.
    const candidates = posted.map(p => {
      const {name, t, amount, id} = p;
      const row = {id, account:mapping.get(key(name)), date:t.date, description:t.description, amount,
        category:classify(t, amount, state.rules || []), imported:true, sourceLabel:t.description};
      return {...p, row};
    });
    const incoming = candidates.map(p => p.row);
    const fresh = posted.some(p => !seen.has(p.id));
    const matches = fresh ? Importer.matchRows(incoming, ledger, !!state.note) : [];
    const prior = [...ledger, ...box.held.map(h => h.row)];
    const additions = [];
    for (const [i, {t, base, row, id}] of candidates.entries()) {
      if (seen.has(id)) { result.skipped++; continue; }
      seen.add(id);
      box.seen.push({id, date:t.date});
      const match = matches[i];
      if (match.kind === 'exact') { result.skipped++; continue; }
      const reasons = [];
      if (t.flag) reasons.push(t.flag === 'duplicate' ? 'Flagged duplicate' : 'Flagged unusual');
      if (row.amount > 100 || row.amount < -100) reasons.push('Over $100');
      if (match.kind !== 'new' || counts.get(base) > 1 || prior.some(b => possible(row, b))
        || incoming.some(b => b !== row && possible(row, b))) reasons.push('Possible overlap');
      if (t.type === 'deposit') reasons.push('Check deposit');
      else if (t.type === 'transfer') reasons.push('Check outgoing transfer');
      else if (t.type === 'payment') reasons.push('Check card payment');
      else if (['Transfers','Investments','Income'].includes(row.category)) reasons.push('Check entry type');
      else if (row.category === 'Other') reasons.push('Choose a category');
      if (reasons.length) {
        box.held.push({id, reason:reasons.join(' · '), row});
        result.held++;
      } else {
        additions.push(row);
        result.added++;
      }
    }
    check(box.held.length <= 1500 && box.seen.length <= 12000, 'Review outstanding entries before adding more reports.');
    state.inbox = box;
    state.transactions.push(...additions);
    return result;
  }
  function resolve(state, id, categoryOrNull) {
    const index = state.inbox.held.findIndex(item => item.id === id);
    if (index < 0) return false;
    const {row} = state.inbox.held[index];
    if (categoryOrNull !== null) {
      check(categories.includes(categoryOrNull) && !(categoryOrNull === 'Income' && row.amount > 0),
        'Choose a valid category. Income must be a credit.');
      state.transactions.push({...row, id:crypto.randomUUID(), confirmed:true, category:categoryOrNull});
    }
    state.inbox.held.splice(index, 1);
    return true;
  }
  globalThis.Inbox = Object.freeze({parse, blank, validate, unmapped, merge, resolve});
})();
