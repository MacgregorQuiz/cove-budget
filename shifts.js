// Explain one category's net spending change using the same rows and
// observed month count as Drivers.compare. No account data is persisted.
(() => {
  'use strict';
  const excluded = new Set(['Income', 'Investments', 'Transfers']);
  const dollars = cents => (Math.round(cents) || 0) / 100;

  function totals(rows) {
    let count = 0, gross = 0, refunds = 0;
    for (const row of rows) {
      if (excluded.has(row.category)) continue;
      const cents = Math.round(Number(row.amount) * 100);
      if (!Number.isSafeInteger(cents) || !cents) continue;
      if (cents < 0) refunds -= cents;
      else { count++; gross += cents; }
    }
    return {count, gross, refunds};
  }

  // Allocate fractional cents to the largest remainders. Independently
  // rounded components could otherwise differ from the headline by a cent.
  function allocate(parts, change) {
    const cents = parts.map(Math.floor);
    const remainder = parts.map((part, i) => part - cents[i]);
    const order = [0, 1, 2].sort((a, b) => remainder[b] - remainder[a]);
    const extra = change - cents.reduce((a, b) => a + b, 0);
    for (const i of order.slice(0, extra)) cents[i]++;
    return cents.map(dollars);
  }

  function split(rows, priorRows, n) {
    const now = totals(rows);
    const net = now.gross - now.refunds;
    const result = {
      current: dollars(net), average: null, change: null,
      count: now.count, avgCount: null,
      ticket: now.count ? dollars(now.gross / now.count) : null, avgTicket: null,
      refunds: dollars(now.refunds), avgRefunds: null,
      frequencyEffect: null, ticketEffect: null, refundEffect: null
    };
    if (!Number.isSafeInteger(n) || n < 1) return result;
    const prior = totals(priorRows);
    const average = Math.round((prior.gross - prior.refunds) / n);
    const change = net - average;
    // Price today's purchase count at the prior average size. When one
    // period has no purchases, attribute the entire gross change to count.
    const atPriorSize = prior.count ? prior.gross * (now.count / prior.count) : now.gross;
    const [frequencyEffect, ticketEffect, refundEffect] = allocate([
      atPriorSize - prior.gross / n,
      now.gross - atPriorSize,
      prior.refunds / n - now.refunds
    ], change);
    return {
      ...result, average: dollars(average), change: dollars(change),
      avgCount: prior.count / n,
      avgTicket: prior.count ? dollars(prior.gross / prior.count) : null,
      avgRefunds: dollars(prior.refunds / n),
      frequencyEffect, ticketEffect, refundEffect
    };
  }
  globalThis.Shifts = {split};
})();
