// All inputs come from the open plan. No hypothetical expense is written back.
(() => {
  'use strict';
  const excluded = new Set(['Investments', 'Income', 'Transfers']);
  const cents = n => Math.round(n * 100);
  const dollars = n => n / 100 || 0;
  const expense = t => !excluded.has(t.category) && cents(t.amount) !== 0;

  function coverage(rows, m, date, account = '') {
    const accounts = new Set(), active = new Set();
    let last = '', previous = '';
    const live = m === date.slice(0, 7);
    for (const row of rows) {
      if (row.date > date || (account && account !== row.account)) continue;
      const period = row.date.slice(0, 7);
      if (period > m) continue;
      accounts.add(row.account);
      if (!expense(row)) continue;
      if (period === m) {
        active.add(row.account);
        if (row.date > last) last = row.date;
      } else if (previous < period) previous = period;
    }
    const day = live ? Number((last || date).slice(-2)) : 31;
    return {last, day, previous, total: accounts.size, active: active.size,
      partial: (live && last !== date) || active.size < accounts.size};
  }

  function budget(rows, limits, m, date) {
    const amounts = Object.create(null);
    for (const t of rows) {
      if (t.date > date || !t.date.startsWith(m) || !expense(t)) continue;
      const n = cents(t.amount);
      amounts[t.category] = (amounts[t.category] || 0) + n;
    }
    return balances(amounts,limits);
  }

  // Amounts are in cents. A zero freeze limit prohibits spending.
  function balances(amounts, limits, freeze=false) {
    const all = Object.values(amounts).reduce((n,v)=>n+v,0);
    let cap = 0, hasLimit = false;
    const items = Object.entries(limits).map(([name, {base, limit}]) => {
      const value = amounts[name] || 0, max = cents(limit);
      const set = freeze || base > 0;
      hasLimit ||= set;
      cap += max;
      const status = !set ? 'unset' : value > max ? 'over' : freeze && !max ? 'paused' : value === max ? 'at'
        : value * 5 >= max * 4 ? 'near' : 'open';
      return {name, spent: dollars(value), limit: set ? limit : null, status,
        left: set ? dollars(max - (freeze && !max ? Math.max(0,value) : value)) : null};
    });
    const rank = {over: 0, at: 1, near: 2, unset: 3, open: 4, paused: 5};
    items.sort((a,b) => rank[a.status]-rank[b.status] || a.left-b.left || b.spent-a.spent);
    return {items, left: hasLimit ? dollars(cap-all) : null,
      watch: items.filter(x => ['over','at','near'].includes(x.status)),
      unbudgeted: items.filter(x => x.status === 'unset' && x.spent > 0)};
  }

  // Cash is an independent snapshot covering only the days before payday.
  // Monthly limits already include any carry. Never subtract a commitment twice.
  function purchase(model, payday, category, amount) {
    const item = model.items.find(x => x.name === category);
    const n = cents(amount);
    if (!item || !Number.isSafeInteger(n) || n <= 0 || n > 999999999900 || n / 100 !== amount) return null;
    const after = x => x == null ? null : dollars(cents(x) - n);
    const cash = payday?.status === 'ready' ? dollars(cents(payday.available) - cents(payday.shortfall)) : null;
    const remaining = after(cash);
    return {category: after(item.left), month: after(model.left), cash, remaining,
      daily: remaining !== null && remaining >= 0 && payday.days > 0
        ? dollars(Math.floor(cents(remaining) / payday.days)) : null};
  }

  function little(rows, m, date, under = 20) {
    if (![10,20,50].includes(under)) throw Error('Choose a purchase size.');
    const day = coverage(rows, m, date).day;
    const end = m === date.slice(0,7) ? date : m + '-31';
    const selected = [], earlier = new Map();
    const start = Forecast.monthAdd(m, -3);
    for (const t of rows) {
      if (t.date > date || t.date > end || t.date < start || !expense(t)) continue;
      const period = t.date.slice(0,7);
      if (period !== m && !earlier.has(period)) earlier.set(period, []);
      if (Number(t.date.slice(-2)) > day || !Insights.isSmall(t, under)) continue;
      (period === m ? selected : earlier.get(period)).push(t);
    }
    const byMerchant = new Map();
    for (const t of selected) {
      const name = Drivers.merchant(t.description);
      if (!byMerchant.has(name)) byMerchant.set(name, []);
      byMerchant.get(name).push(t);
    }
    const total = list => list.reduce((a,r) => a + cents(r.amount), 0);
    const merchants = [...byMerchant].map(([name, list]) => ({
      name, rows: list, total: dollars(total(list))
    })).sort((a,b) => b.total - a.total || a.name.localeCompare(b.name));
    const count = earlier.size;
    const mean = count ? Math.round(total([...earlier.values()].flat()) / count) : null;
    return {rows: selected, merchants, count, day, total: dollars(total(selected)),
      average: mean === null ? null : dollars(mean),
      change: mean === null ? null : dollars(total(selected)-mean)};
  }

  globalThis.Checkin = {coverage, budget, balances, purchase, little};
})();
