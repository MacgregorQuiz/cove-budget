// Merge three validated, normalized plans in memory. A conflict rejects the
// entire merge. Neither branch is a backup that can be silently overwritten.
(() => {
  'use strict';
  const conflict = () => { throw Error('Conflicting plan edits'); };
  const unsafe = key => ['__proto__', 'prototype', 'constructor'].includes(key);
  const lists = ['transactions', 'excluded', 'goals', 'events'];

  function equal(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object' ||
        Array.isArray(a) !== Array.isArray(b)) return false;
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length &&
      keys.every(k => Object.hasOwn(b, k) && equal(a[k], b[k]));
  }

  function choose(base, local, remote) {
    if (equal(local, remote) || equal(base, remote)) return local;
    if (equal(base, local)) return remote;
    conflict();
  }

  // Keep modules atomic, especially connection credentials and the inbox
  // receipt history. Only spending limits merge one category at a time.
  function fields(sources, skip = []) {
    const entries = [];
    for (const key of new Set(sources.flatMap(Object.keys))) {
      if (unsafe(key)) conflict();
      if (skip.includes(key)) continue;
      const value = choose(...sources.map(s => Object.hasOwn(s, key) ? s[key] : undefined));
      if (value !== undefined) entries.push([key, value]);
    }
    return Object.fromEntries(entries);
  }

  const normalize = s => s.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
  const key = (...parts) => JSON.stringify(parts);

  // Compare edits *between* branches only. Deliberate repeated charges already
  // in one plan stay separate. Never guess which of two new IDs should survive.
  function signatures({section, item}) {
    if (section === 'goals') return [key('goal', normalize(item.name))];
    if (section === 'events') {
      // Same-month salary changes are applied in entry order in Forecast.
      const salary = item.type === 'raise' || item.type === 'promotion';
      return [salary ? key('pay', item.month) : key(item.type, item.month, item.amount, item.high)];
    }
    const row = section === 'held' ? item.row : item;
    const amount = Math.round(row.amount * 100);
    const keys = [];
    if (row.statementRef) keys.push(key('reference', row.statementRef, Math.sign(amount)));
    for (const date of [row.date, row.postedDate, row.sourceDate]) {
      if (!date) continue;
      // sourceDate can be a statement end date common to many purchases.
      if (date === row.date || date === row.postedDate) {
        keys.push(key('account', normalize(row.account), date, amount));
      }
      for (const label of [row.description, row.sourceLabel]) {
        if (label) keys.push(key('label', normalize(label), date, amount));
      }
    }
    return keys;
  }

  // Keep the relative order from both sides around their common entries.
  // Relative ordering matters for forecast events with the same effective date.
  function order(base, local, remote) {
    if (equal(local, remote) || equal(remote, base)) return local;
    if (equal(local, base)) return remote;
    const left = new Set(local), right = new Set(remote), ids = [];
    let i = 0, j = 0;
    while (i < local.length || j < remote.length) {
      if (i < local.length && !right.has(local[i])) ids.push(local[i++]);
      else if (j < remote.length && !left.has(remote[j])) ids.push(remote[j++]);
      else if (local[i] === remote[j]) { ids.push(local[i++]); j++; }
      else conflict();
    }
    return ids;
  }

  function rows(sources, sections, out) {
    // A move between held, posted and excluded is one edit to the same row.
    const maps = sources.map(s => {
      const map = new Map();
      for (const section of sections) {
        for (const item of section === 'held' ? s.inbox?.held || [] : s[section]) {
          const id = item.id;
          if (typeof id !== 'string' || !id || unsafe(id) || map.has(id)) conflict();
          if (section === 'held' && item.row.id !== id) conflict();
          map.set(id, {section, item});
        }
      }
      return map;
    });
    const result = new Map(), changes = [new Set(), new Set()];
    let added = false, unresolved = false;
    const ledger = sections.includes('held');
    const ids = new Set(maps.flatMap(m => [...m.keys()]));
    if (ledger) {
      const seen = sources.map(s => new Set(s.inbox?.seen.map(r => r.id)));
      for (const id of seen[1]) {
        if (seen[0].has(id) || !seen[2].has(id)) continue;
        // A shared receipt may have been skipped as an exact match on one
        // device, but imported on another. Its presence in seen is not enough.
        if (!equal(maps[1].get(id), maps[2].get(id))) conflict();
        if (!maps[1].has(id)) unresolved = true;
      }
    }
    for (const id of ids) {
      const [base, local, remote] = maps.map(m => m.get(id));
      if (equal(local, remote)) {
        if (local) result.set(id, local);
        else if (base.section === 'held') unresolved = true;
        continue;
      }
      const value = choose(base, local, remote);
      if (value) result.set(id, value);
      if (!base && value?.section !== 'held') added = true;
      const changed = changes[value === local ? 0 : 1];
      // Include the old identity too, e.g. excluding opposite members of
      // the same pair of duplicates must not remove both from spending.
      for (const record of [base, value]) {
        if (record) for (const k of signatures(record)) changed.add(k);
      }
    }
    // Older approvals received a fresh UUID. Without a stable ID we cannot
    // distinguish two skips from one skip and one approval plus a new row.
    if (unresolved && added) conflict();
    for (const k of changes[0]) if (changes[1].has(k)) conflict();
    for (const section of sections) {
      if (section === 'held') continue; // already retained with the chosen inbox
      const sequences = sources.map(s => s[section].map(r => r.id)
        .filter(id => result.get(id)?.section === section));
      out[section] = order(...sequences).map(id => result.get(id).item);
    }
  }

  function merge(base, local, remote) {
    try {
      const sources = [base, local, remote];
      const out = fields(sources, ['budgets', ...lists]);
      out.budgets = fields(sources.map(s => s.budgets));
      rows(sources, ['transactions', 'excluded', 'held'], out);
      rows(sources, ['goals'], out);
      rows(sources, ['events'], out);
      const goals = new Set(out.goals.map(g => g.id));
      if (out.progress?.pin && !goals.has(out.progress.pin)) conflict();
      if (out.progress?.entries?.some(e => !goals.has(e.goal))) conflict();
      return structuredClone(out);
    } catch { return null; }
  }
  globalThis.Reconcile = Object.freeze({merge});
})();
