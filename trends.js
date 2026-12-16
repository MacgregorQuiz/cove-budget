// Calendar comparisons in CAD. Preserve gaps, zero-spend months and credits separately.
(() => {
  'use strict';
  const excluded = new Set(['Income', 'Investments', 'Transfers']);
  const windows = [3, 6, 12, 24, 36, 60];
  const cents = row => Math.round(Number(row.amount) * 100);
  const dollars = value => Math.round(value) / 100 || 0;
  const dayOf = row => Number(row.date.slice(-2));

  function daysInMonth(month) {
    const year = Number(month.slice(0, 4)), m = Number(month.slice(5));
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    return m === 2 ? (leap ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31;
  }

  function collect(transactions, month, category, opts) {
    const lookback = windows.includes(Number(opts.lookback)) ? Number(opts.lookback) : 3;
    const day = Math.min(31, Math.max(1, Math.trunc(Number(opts.day) || 31)));
    const buckets = new Map(), accounts = new Set();
    for (let ago = lookback; ago >= 0; ago--) {
      const key = globalThis.Forecast.monthAdd(month, -ago);
      buckets.set(key, {month: key, accounts: new Set(), rows: [], gross: 0, credits: 0, count: 0});
    }
    for (const row of transactions) {
      if (opts.asOf && row.date > opts.asOf) continue;
      if (excluded.has(row.category) || (opts.account && row.account !== opts.account)) continue;
      if (!/^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.test(row.date)) continue;
      const bucket = buckets.get(row.date.slice(0, 7));
      if (!bucket) continue;
      const amount = cents(row);
      if (!Number.isSafeInteger(amount) || !amount) continue;
      // Match Drivers: a different category or a later charge establishes coverage.
      accounts.add(row.account);
      bucket.accounts.add(row.account);
      if (dayOf(row) > day || (category && row.category !== category)) continue;
      bucket.rows.push(row);
      if (amount < 0) bucket.credits -= amount;
      else {
        bucket.count++;
        bucket.gross += amount;
      }
    }
    return {buckets: [...buckets.values()], accountCount: accounts.size, day};
  }

  function series(transactions, month, category = '', opts = {}) {
    const {buckets, accountCount, day} = collect(transactions, month, category, opts);
    const months = buckets.map(b => {
      const observed = b.accounts.size > 0;
      return {
        month: b.month, observed,
        spend: observed ? dollars(b.gross - b.credits) : null,
        purchases: observed ? b.count : null,
        averagePurchase: b.count ? dollars(b.gross / b.count) : null,
        refunds: observed ? dollars(b.credits) : null,
        accounts: b.accounts.size,
        partial: observed && (b.accounts.size < accountCount || day < daysInMonth(b.month)),
        rows: b.rows
      };
    });
    return {months, comparison: globalThis.Drivers.compare(opts.asOf ? transactions.filter(t => t.date <= opts.asOf) : transactions, month, category, opts)};
  }

  function pace(transactions, month, category = '', opts = {}) {
    const {buckets, day} = collect(transactions, month, category, opts);
    const selected = buckets.pop(), prior = buckets.filter(b => b.accounts.size);
    const end = Math.min(day, daysInMonth(month));
    const current = Array(end + 1).fill(0), history = Array(end + 1).fill(0);
    function add(bucket, totals) {
      for (const row of bucket.rows) {
        const d = dayOf(row);
        if (d <= end || day === 31) totals[Math.min(d, end)] += cents(row);
      }
    }
    add(selected, current);
    for (const bucket of prior) add(bucket, history);
    let cumulative = 0, priorSum = 0;
    const points = [];
    // A shorter prior month contributes its closing total throughout the remaining days.
    for (let d = 1; d <= end; d++) {
      cumulative += current[d];
      priorSum += history[d];
      points.push({
        day: d,
        spend: selected.accounts.size ? dollars(cumulative) : null,
        average: prior.length ? dollars(priorSum / prior.length) : null
      });
    }
    return {points};
  }

  globalThis.Trends = {series, pace};
})();
