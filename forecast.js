// CAD in and out. Keep cumulative amounts in integer cents.
(() => {
  'use strict';

  const number = x => Number.isFinite(+x) ? +x : 0;
  const cents = x => Math.round(number(x) * 100);
  const dollars = x => x / 100;
  const nonnegative = x => Math.max(0, cents(x));
  const takeHome = (amount, percent) =>
    Math.round(amount * Math.min(100, Math.max(0, number(percent))) / 100);
  const validMonth = s => /^\d{4}-(0[1-9]|1[0-2])$/.test(s);

  function index(month) {
    if (!validMonth(month)) throw new RangeError('Expected YYYY-MM');
    return Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1;
  }

  function monthAdd(month, offset) {
    const n = index(month) + offset;
    if (!Number.isInteger(n) || n < 0 || n >= 120000) throw new RangeError('Invalid month offset');
    return String(Math.floor(n / 12)).padStart(4, '0') + '-' + String(n % 12 + 1).padStart(2, '0');
  }

  // A month with only transfers or pay deposits gives no spending evidence.
  function history(state, startMonth) {
    const first = monthAdd(startMonth, -3);
    const excluded = new Set(['Transfers', 'Income', 'Investments']);
    const months = new Set(), totals = new Map();
    let total = 0;
    for (const t of state.transactions || []) {
      const month = String(t.date).slice(0, 7);
      const category = t.category || 'Other';
      if (!validMonth(month) || month < first || month >= startMonth || excluded.has(category)) continue;
      months.add(month);
      total += cents(t.amount);
      totals.set(category, (totals.get(category) || 0) + cents(t.amount));
    }
    const mean = value => months.size ? dollars(Math.round(value / months.size)) : 0;
    return {
      months: [...months].sort(),
      average: mean(total),
      byCategory: Object.fromEntries([...totals].map(([key, value]) => [key, mean(value)]))
    };
  }

  // Distribute fractional cents over the year so twelve full months reconcile.
  function monthly(annual, m) {
    return Math.round(annual * m / 12) - Math.round(annual * (m - 1) / 12);
  }

  function oneTimeBonus(event, scenario) {
    const low = nonnegative(event.amount), high = nonnegative(event.high);
    if (high <= low) return low; // Fixed bonuses apply in every range scenario.
    if (scenario === 'none') return 0;
    if (scenario === 'low') return low;
    if (scenario === 'high') return high;
    return Math.round((low + high) / 2);
  }

  // Reimburse a single gym bill, drawing from the oldest pool first. The
  // twelve-month window is a modeling assumption, not a plan expiry date.
  function gymCredit(pools, monthIndex, health) {
    const active = pools.filter(p => p.start <= monthIndex && monthIndex < p.start + 12 && p.remaining > 0);
    const bill = Math.min(health, Math.max(0, ...active.map(p => p.monthly)));
    let credit = 0;
    for (const pool of active) {
      const applied = Math.min(bill - credit, pool.monthly, pool.remaining);
      pool.remaining -= applied;
      credit += applied;
      if (credit === bill) break;
    }
    return credit;
  }

  function project(state, startMonth, months, options = {}) {
    if (!Number.isInteger(months) || months < 0) throw new RangeError('Invalid projection length');
    const past = options.spending === 'history' && history(state, startMonth);
    const useHistory = past && past.months.length;
    const spendBeforeBenefit = useHistory ? cents(past.average)
      : Object.values(state.budgets || {}).reduce((sum, limit) => sum + nonnegative(limit), 0);
    const health = nonnegative(useHistory ? past.byCategory.Health : state.budgets?.Health);
    const goals = (state.goals || []).map(g => {
      const end = String(g.deadline || '').slice(0, 7);
      const target = nonnegative(g.target);
      return {
        id: g.id, investment: g.type === 'investment', fixed: nonnegative(g.monthly),
        end: validMonth(end) ? index(end) : Infinity,
        remaining: !target && g.type === 'investment' ? Infinity : Math.max(0, target - nonnegative(g.saved))
      };
    });
    // A promotion replaces the annual base. Same-month changes follow entry order.
    const events = options.events === false ? [] : (state.events || [])
      .filter(e => validMonth(e.month)).sort((a, b) => a.month.localeCompare(b.month));
    // For a benefit already available, amount is the balance at forecast start.
    const pools = events.filter(e => e.type === 'benefit' &&
      (e.confirmed === true || options.includeEstimatedBenefit === true))
      .map(e => ({ start: index(e.month), remaining: nonnegative(e.amount), monthly: nonnegative(e.monthly) }));
    let annual = nonnegative(state.salary), cash = cents(state.cash), cursor = 0;
    const result = [];
    for (let i = 0; i < months; i++) {
      const month = monthAdd(startMonth, i), m = Number(month.slice(5));
      let grossBonus = m === Number(state.bonusMonth) ? nonnegative(state.bonus) : 0;
      while (cursor < events.length && events[cursor].month <= month) {
        const event = events[cursor++];
        if (event.type === 'promotion') annual = nonnegative(event.amount);
        if (event.type === 'raise') annual = Math.round(annual * Math.max(0, 100 + number(event.amount)) / 100);
        if (event.type === 'bonus' && event.month === month) grossBonus += oneTimeBonus(event, options.bonusCase);
      }
      const gross = monthly(annual, m) + grossBonus;
      const baseNet = monthly(takeHome(annual, state.rate), m);
      const bonus = takeHome(grossBonus, state.bonusRate ?? state.rate);
      const net = baseNet + bonus;
      const benefit = gymCredit(pools, index(month), health);
      const spend = spendBeforeBenefit - benefit;
      let reserved = 0, investment = 0;
      const contributions = goals.map(g => {
        const left = g.end - index(month) + 1;
        const automatic = Number.isFinite(left) && left > 0 && Number.isFinite(g.remaining);
        const planned = g.fixed || (automatic ? Math.round(g.remaining / left) : 0);
        const amount = left > 0 ? Math.min(g.remaining, planned) : 0;
        g.remaining -= amount;
        if (g.investment) investment += amount;
        else reserved += amount;
        return { id: g.id, amount: dollars(amount) };
      });
      const free = net - spend - reserved - investment;
      cash += free;
      result.push({
        month, gross: dollars(gross), baseNet: dollars(baseNet), bonusGross: dollars(grossBonus), bonus: dollars(bonus),
        spendBeforeBenefit: dollars(spendBeforeBenefit), benefit: dollars(benefit),
        net: dollars(net), spend: dollars(spend), goals: dollars(reserved),
        investment: dollars(investment), free: dollars(free), cash: dollars(cash),
        contributions, annualSalary: dollars(annual)
      });
    }
    return result;
  }

  globalThis.Forecast = { project, monthAdd, history };
})();
