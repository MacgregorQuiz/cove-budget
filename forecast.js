// CAD in and out. Keep cumulative amounts in integer cents.
(() => {
  'use strict';

  const number = x => Number.isFinite(+x) ? +x : 0;
  // Round monetary ties away from zero, including decimal inputs such as 1.005.
  function rounded(x) {
    const a = Math.abs(x);
    return Math.sign(x) * Math.round(a + Math.min(1e-7, a * Number.EPSILON));
  }
  const cents = x => rounded(number(x) * 100);
  const dollars = x => x / 100;
  const nonnegative = x => Math.max(0, cents(x));
  const takeHome = (amount, percent) =>
    rounded(amount * Math.min(100, Math.max(0, number(percent))) / 100);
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

  // Schedule contributions in cents through the due month. Only the first
  // cycle has a manually entered opening balance. Subsequent cycles run 12 months.
  function fundMonth(fund, month) {
    const elapsed = index(month) - index(fund.due);
    const cycle = Math.max(0, Math.ceil(elapsed / 12));
    const due = monthAdd(fund.due, cycle * 12);
    const start = cycle ? monthAdd(due, -11) : fund.start;
    const target = nonnegative(fund.amount);
    const initial = cycle ? 0 : nonnegative(fund.saved);
    const count = duration(start, due);
    const step = Math.max(0, duration(start, month));
    const balance = i => initial + Math.round((target - initial) * i / count);
    const opening = balance(Math.max(0, step - 1));
    return { due, opening: dollars(opening), reserve: dollars(balance(step) - opening),
      balance: dollars(balance(step)) };
  }

  // A linked bill was paid with earmarked money. Keep the original ledger
  // intact and charge only the excess to free cash, once per annual cycle.
  function regularExpenses(state, rows, history = false) {
    if (!state.funds?.length) return rows;
    const funds = new Map(state.funds.map(f=>[f.id,f])), used = new Map();
    // A single coverage ceiling per cycle keeps split payments order independent.
    const caps=new Map();
    if(history)for(const t of rows){
      const f=funds.get(t.fundId);
      if(!f||t.amount<=0||['Income','Transfers','Investments'].includes(t.category))continue;
      const k=f.id+t.date.slice(0,7);
      caps.set(k,Math.max(caps.get(k)||0,nonnegative(t.fundCap??f.amount)));
    }
    return rows.map(t => {
      const fund = funds.get(t.fundId);
      if (!fund || t.amount <= 0 || ['Income','Transfers','Investments'].includes(t.category)) return t;
      const month = t.date.slice(0,7);
      // Repricing or rescheduling a fund must not reclassify a linked past bill.
      if (!history && (month < fund.due || month.slice(5) !== fund.due.slice(5))) return t;
      const key = fund.id + month;
      const paid = used.get(key) || 0;
      const cap = history ? caps.get(key) : nonnegative(fund.amount);
      const offset = Math.min(Math.max(0,cap-paid), cents(t.amount));
      used.set(key,paid+offset);
      return { ...t, amount: dollars(cents(t.amount)-offset) };
    });
  }

  // A month with only transfers or pay deposits gives no spending evidence.
  function expensesByMonth(state, startMonth, count) {
    const first = monthAdd(startMonth, -count);
    const excluded = new Set(['Transfers', 'Income', 'Investments']);
    const records = new Map();
    for (const t of regularExpenses(state, state.transactions || [], true)) {
      const month = String(t.date).slice(0, 7);
      const category = t.category || 'Other';
      if (!validMonth(month) || month < first || month >= startMonth || excluded.has(category) || !cents(t.amount)) continue;
      if (!records.has(month)) records.set(month, new Map());
      const totals = records.get(month);
      totals.set(category, (totals.get(category) || 0) + cents(t.amount));
    }
    return records;
  }

  function prior(records, startMonth, count) {
    const first = monthAdd(startMonth, -count);
    const months = [...records.keys()].filter(m => first <= m && m < startMonth).sort();
    const totals = new Map();
    let total = 0;
    for (const month of months) for (const [category, value] of records.get(month)) {
      total += value;
      totals.set(category, (totals.get(category) || 0) + value);
    }
    const mean = value => months.length ? dollars(rounded(value / months.length)) : 0;
    return {
      months,
      average: mean(total),
      byCategory: Object.fromEntries([...totals].map(([key, value]) => [key, mean(value)]))
    };
  }

  function history(state, startMonth) {
    return prior(expensesByMonth(state, startMonth, 3), startMonth, 3);
  }

  // Replay the rolling estimate using only records preceding each test month.
  function backtest(state, startMonth) {
    const records = expensesByMonth(state, startMonth, 9);
    const rows = [];
    let error = 0;
    for (let offset = -6; offset < 0; offset++) {
      const month = monthAdd(startMonth, offset);
      if (!records.has(month)) continue;
      const estimate = prior(records, month, 3).average;
      if (estimate <= 0) continue;
      const actual = prior(records, monthAdd(month, 1), 1).average;
      rows.push({ month, estimate, actual });
      error += Math.abs(cents(actual) - cents(estimate));
    }
    return { rows, error: rows.length ? dollars(rounded(error / rows.length)) : null };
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
    const useHistory = past && past.average > 0;
    const typical = useHistory ? cents(past.average)
      : Object.values(state.budgets || {}).reduce((sum, limit) => sum + nonnegative(limit), 0);
    const spendBeforeBenefit = options.stress ? rounded(typical * 110 / 100) : typical;
    const health = nonnegative(useHistory ? past.byCategory.Health : state.budgets?.Health);
    const trial = options.trial;
    const logged = new Map();
    for (const e of state.progress?.entries || []) {
      if (e.date.slice(0, 7) === startMonth) logged.set(e.goal, (logged.get(e.goal) || 0) + nonnegative(e.amount));
    }
    const goals = (state.goals || []).map(g => {
      const end = String(g.deadline || '').slice(0, 7);
      const target = nonnegative(g.target);
      return {
        id: g.id, investment: g.type === 'investment', fixed: nonnegative(g.monthly), logged: logged.get(g.id) || 0,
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
        if (event.type === 'raise') annual = rounded(annual * Math.max(0, 100 + number(event.amount)) / 100);
        if (event.type === 'bonus' && event.month === month) grossBonus += oneTimeBonus(event, options.bonusCase);
      }
      const gross = monthly(annual, m) + grossBonus;
      const baseNet = monthly(takeHome(annual, state.rate), m);
      const bonus = takeHome(grossBonus, state.bonusRate ?? state.rate);
      const net = baseNet + bonus;
      // This month's recorded amounts are floors, not additional charges.
      const outlay = i ? spendBeforeBenefit : Math.max(spendBeforeBenefit, nonnegative(options.recordedSpend));
      const benefit = gymCredit(pools, index(month), Math.min(health, outlay));
      const due = trial && month >= trial.month && (month === trial.month || trial.cadence === 'monthly' ||
        (trial.cadence === 'annual' && month.slice(5) === trial.month.slice(5)));
      const extra = due ? nonnegative(trial.amount) : 0;
      const spend = outlay - benefit + extra;
      let reserved = 0, investment = 0;
      const contributions = goals.map(g => {
        const left = g.end - index(month) + 1;
        const automatic = Number.isFinite(left) && left > 0 && Number.isFinite(g.remaining);
        // Saved already includes this month's deposits. Reconstruct the opening
        // target for the split, then show only the unpaid portion to Payday.
        const paid = i === 0 ? g.logged : 0;
        const planned = g.fixed || (automatic ? Math.round((g.remaining + paid) / left) : 0);
        const amount = left > 0 ? Math.min(g.remaining, Math.max(0, planned - paid)) : 0;
        g.remaining -= amount;
        if (g.investment) investment += paid + amount;
        else reserved += paid + amount;
        return { id: g.id, amount: dollars(amount), ...(paid ? { paid: dollars(paid) } : {}) };
      });
      if (!i) investment = Math.max(investment, nonnegative(options.recordedInvestment));
      const funds = (state.funds || []).reduce((n,f)=>n+cents(fundMonth(f,month).reserve),0);
      const free = net - spend - reserved - investment - funds;
      cash += free;
      result.push({
        month, gross: dollars(gross), baseNet: dollars(baseNet), bonusGross: dollars(grossBonus), bonus: dollars(bonus),
        spendBeforeBenefit: dollars(outlay + extra), benefit: dollars(benefit),
        ...(trial ? { extra: dollars(extra) } : {}),
        ...(state.funds?.length ? { funds: dollars(funds) } : {}),
        net: dollars(net), spend: dollars(spend), goals: dollars(reserved),
        investment: dollars(investment), free: dollars(free), cash: dollars(cash),
        contributions, annualSalary: dollars(annual)
      });
    }
    return result;
  }

  const duration = (start, end) => index(end) - index(start) + 1;
  globalThis.Forecast = { project, monthAdd, duration, history, backtest, fundMonth, regularExpenses };
})();
