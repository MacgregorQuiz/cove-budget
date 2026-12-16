const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../forecast.js');
const { project, monthAdd, history } = globalThis.Forecast;

test('calendar boundaries do not depend on day or timezone', () => {
  assert.equal(monthAdd('2025-12', 1), '2026-01');
  assert.equal(monthAdd('2025-01', -14), '2023-11');
  assert.equal(monthAdd('2024-02', 24), '2026-02');
  assert.throws(() => monthAdd('2025-13', 1), RangeError);
  assert.throws(() => project({}, '2025-01', -1), RangeError);
});

test('gross and net bonuses are separated, annual bonuses repeat, optional events can be removed', () => {
  const state = {
    salary: 60000, rate: 75, bonus: 5000, bonusMonth: 2, bonusRate: 55,
    budgets: { Housing: 800, Dining: 200 }, cash: 500,
    events: [
      { type: 'promotion', month: '2025-03', amount: 84000 },
      { type: 'bonus', month: '2025-02', amount: 1000 },
      { type: 'raise', month: '2025-02', amount: 10 },
      { type: 'bonus', month: '2024-12', amount: 8000 }
    ]
  };
  const before = structuredClone(state);
  const run = project(state, '2025-01', 14);
  assert.deepEqual(run[0], {
    month: '2025-01', gross: 5000, baseNet: 3750, bonus: 0, net: 3750, spend: 1000,
    goals: 0, investment: 0, free: 2750, cash: 3250, contributions: [], annualSalary: 60000
  });
  assert.equal(run[1].gross, 11500);
  assert.equal(run[1].bonus, 3300);
  assert.equal(run[1].net, 7425);
  assert.equal(run[1].cash, 9675);
  assert.equal(run[2].annualSalary, 84000);
  assert.equal(run[13].bonus, 2750);
  const without = project(state, '2025-01', 3, { events: false });
  assert.equal(without[1].net, 6500);
  assert.equal(without[2].annualSalary, 60000);
  assert.equal(project(state, '2025-04', 1)[0].annualSalary, 84000);
  assert.deepEqual(state, before);
});

test('reconciles annual gross and take-home to the cent', () => {
  const state = { salary: 50000, rate: 73.25 };
  const run = project(state, '2025-10', 12);
  assert.equal(run.reduce((n, row) => n + Math.round(row.gross * 100), 0), 5000000);
  assert.equal(run[11].cash, 36625);
});

test('allocations include the deadline month, cap at the target and reveal funding gaps', () => {
  const state = {
    cash: 200, goals: [
      { id: 1, type: 'travel', target: 200, saved: 100, deadline: '2026-02-10' },
      { id: 2, type: 'savings', target: 300, saved: 45, monthly: 200, deadline: '2026-05-01' },
      { id: 3, type: 'investment', monthly: 50, target: 0 },
      { id: 4, type: 'investment', monthly: 50, target: 500, deadline: '2025-12-15' },
      { id: 5, type: 'travel', target: 400, saved: 50, monthly: 100, deadline: '2025-11-02' },
      { id: 6, type: 'savings', target: 500, saved: 501, deadline: '2026-01-08' }
    ]
  };
  const before = structuredClone(state);
  const run = project(state, '2025-12', 4);
  assert.deepEqual(run.map(r => r.goals), [233.33, 88.34, 33.33, 0]);
  assert.deepEqual(run.map(r => r.investment), [100, 50, 50, 50]);
  assert.deepEqual(run[1].contributions[1], { id: 2, amount: 55 });
  assert.equal(run[3].cash, -405);
  assert.deepEqual(state, before);
});

test('averages prior three months with spending, offsets refunds, excludes transfers and incomplete month', () => {
  const state = {
    budgets: { Dining: 500 },
    transactions: [
      ['2024-09-30', 'Dining', 10000], ['2024-10-01', 'Dining', 200],
      ['2024-11-12', 'Income', -900], ['2024-11-12', 'Investments', 900],
      ['2024-12-15', 'Transfers', 1000], ['2024-12-02', 'Dining', -20],
      ['2024-12-24', 'Shopping', 80], ['2025-01-01', 'Dining', 300]
    ].map(([date, category, amount]) => ({ date, category, amount }))
  };
  assert.deepEqual(history(state, '2025-01'), {
    months: ['2024-10', '2024-12'], average: 130, byCategory: { Dining: 90, Shopping: 40 }
  });
  assert.equal(project(state, '2025-01', 2, { spending: 'history' })[1].spend, 130);
  assert.equal(project(state, '2025-01', 1)[0].spend, 500);
  assert.equal(project(state, '2024-05', 1, { spending: 'history' })[0].spend, 500);
});
