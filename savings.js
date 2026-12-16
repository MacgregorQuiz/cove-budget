// Experiments based on recorded outflows. No balances, limits or transactions are changed.
(() => {
  'use strict';
  const flexible = ['Dining', 'Social', 'Shopping', 'Entertainment'];
  const cents = value => Math.round(Number(value) * 100);
  const money = value => (value / 100).toLocaleString('en-CA', {
    style: 'currency', currency: 'CAD', minimumFractionDigits: value % 100 ? 2 : 0
  });

  // Frequency and ticket size use positive purchases only. All net spend and
  // merchant deltas still include refunds, as in the category detail.
  function purchases(rows) {
    let count = 0, total = 0;
    for (const row of rows) {
      const value = cents(row.amount);
      if (value > 0) {
        count++;
        total += value;
      }
    }
    return {count, ticket: count ? Math.round(total / count) : 0};
  }

  function opportunity(category, comparison, budget, partial, day) {
    const {current, average, drivers, months} = comparison;
    const spent = cents(current), limit = Math.max(0, cents(budget) || 0);
    const mean = cents(average);
    if (spent <= 0) return null;

    // Use the nearest exceeded reference. A low-spend history or a high
    // budget on its own is not evidence that a purchase could be avoided.
    const aboveLimit = !partial && limit > 0 && spent > limit;
    const aboveAverage = months.length && mean > 0 && spent > mean;
    if (!aboveLimit && !aboveAverage) return null;
    const useLimit = aboveLimit && (!aboveAverage || limit >= mean);
    const reference = useLimit ? limit : mean;
    const basis = useLimit ? 'limit' : 'prior average';

    // A refund that did not repeat can drive the largest positive change
    // even though nothing was bought there. Require a net purchase now.
    const candidates = drivers.filter(d => d.current > 0);
    const lead = candidates.find(d => d.delta > 0) ||
      candidates.sort((a, b) => b.current - a.current)[0];
    if (!lead) return null;

    const halfway = Math.floor((spent - reference) / 2);
    const cap = Math.floor(spent / 5);
    const saving = Math.min(halfway, cap, cents(lead.current));
    if (saving <= 0) return null;

    const now = purchases(lead.rows), prior = purchases(lead.priorRows);
    const usual = months.length ? Number((prior.count / months.length).toFixed(2)) : 0;
    const scope = partial ? ' through day ' + day : '';
    const frequency = now.count + (now.count === 1 ? ' purchase' : ' purchases');
    let activity = lead.name + ' accounted for ' + money(cents(lead.current)) + scope + '.';
    if (prior.count && now.count > usual) {
      activity = lead.name + ' had ' + frequency + ' vs ' + usual + ' on average' + scope + '.';
    } else if (prior.count && now.ticket > prior.ticket) {
      activity = 'Purchases at ' + lead.name + ' averaged ' + money(now.ticket) +
        ' vs ' + money(prior.ticket) + ' previously' + scope + '.';
    }
    const goal = 'your ' + money(reference) + ' ' + basis;
    const period = partial ? ' over the same days' : ' for a similar month';
    const action = saving === halfway ? ', halfway back to ' + goal :
      saving === cap ? ', a 20% step toward ' + goal :
      ' by reviewing these charges against ' + goal;
    const explanation = activity + ' Try ' + money(spent - saving) + period + action + '.';
    return {
      category, spend: current, average, limit: limit / 100,
      target: (spent - saving) / 100, saving: saving / 100,
      merchant: lead.name, merchantDelta: lead.delta,
      count: now.count, typicalCount: usual, explanation
    };
  }

  function analyse(state, month, {day = 31, lookback = 3} = {}) {
    const rows = state.transactions || [];
    const cutoff = Math.max(1, Math.min(31, Math.trunc(Number(day) || 31)));
    const checks = globalThis.Insights.analyse(rows, month, cutoff);
    const lastDay = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0)).getUTCDate();
    const partial = cutoff < lastDay;
    const opportunities = [];
    let months = 0;
    for (const category of flexible) {
      const comparison = globalThis.Drivers.compare(rows, month, category, {lookback, day: cutoff});
      // Drivers observes months across all expense categories before filtering.
      months = comparison.months.length;
      const test = opportunity(category, comparison, state.budgets?.[category], partial, cutoff);
      if (test) opportunities.push(test);
    }
    opportunities.sort((a, b) => b.saving - a.saving || a.category.localeCompare(b.category));
    return {...checks, opportunities, months, partial};
  }
  globalThis.Savings = {analyse};
})();
