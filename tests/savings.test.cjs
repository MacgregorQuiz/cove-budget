const test = require('node:test');
const assert = require('node:assert/strict');
require('../drivers.js');
require('../insights.js');
require('../savings.js');
const {analyse} = globalThis.Savings;
const tx = (date, description, amount, category = 'Social') =>
  Object.freeze({date, description, amount, category, account: 'Card'});
const selected = '2030-04';

test('experiments rank flexible categories by possible reduction and reconcile to the cent', () => {
  const state = Object.freeze({
    budgets: Object.freeze({Social: 80, Gaming: 1, Entertainment: 100, Housing: 1, Health: 1}),
    transactions: Object.freeze([
      tx('2030-02-02', 'Cedar Bar', 60), tx('2030-03-03', 'Cedar Bar', 80),
      tx('2030-04-03', 'SQ *Cedar Bar', 55), tx('2030-04-06', 'Cedar Bar', 50.03),
      tx('2030-04-08', 'Cedar Bar', -5),
      tx('2030-04-05', 'Venue', 400, 'Entertainment'),
      tx('2030-04-05', 'Rent', 2000, 'Housing'), tx('2030-04-09', 'Clinic', 400, 'Health'),
      tx('2030-04-10', 'Lunch', 200, 'Dining'), tx('2030-04-11', 'Lunch', -200, 'Dining'),
      tx('2030-04-09', 'Sports', 700, 'Gaming')
    ])
  });
  const result = analyse(state, selected);
  assert.equal(result.months, 2);
  assert.equal(result.partial, false);
  assert.deepEqual(result.opportunities.map(r => r.category), ['Entertainment', 'Social']);
  const [large, small] = result.opportunities;
  assert.deepEqual([large.target, large.saving], [320, 80]);
  assert.deepEqual([small.spend, small.average, small.limit, small.target, small.saving],
    [100.03, 70, 80, 90.02, 10.01]);
  assert.deepEqual([small.merchant, small.merchantDelta, small.count, small.typicalCount],
    ['Cedar Bar', 30.03, 2, 1]);
  assert.match(small.explanation, /2 purchases vs 1/);
  assert.match(small.explanation, /\$80 limit/);
  for (const row of result.opportunities) {
    assert.equal(Math.round(row.target * 100) + Math.round(row.saving * 100), Math.round(row.spend * 100));
    assert.ok(row.saving > 0 && row.target > 0);
  }
});

test('the comparison includes zero months with expense records, skips missing months and respects the cutoff', () => {
  const state = {
    budgets: {Social: 99, Dining: 15},
    transactions: [
      tx('2029-12-05', 'Old', 600), tx('2030-01-04', 'Cedar', 150),
      tx('2030-01-30', 'Cedar', 500), tx('2030-02-28', 'Deposit', -500, 'Income'),
      tx('2030-03-22', 'Rent', 700, 'Housing'),
      tx('2030-04-15', 'Cedar', 100), tx('2030-04-16', 'Cedar', 2000),
      tx('2030-04-01', 'Bistro', 30, 'Dining')
    ]
  };
  const result = analyse(state, selected, {day: 15});
  assert.equal(result.partial, true);
  assert.equal(result.months, 2);
  assert.equal(result.opportunities.length, 1);
  const row = result.opportunities[0];
  assert.deepEqual([row.spend, row.average, row.target, row.saving, row.typicalCount], [100, 75, 87.5, 12.5, 0.5]);
  assert.match(row.explanation, /through day 15/);
  assert.doesNotMatch(row.explanation, /limit/);
  assert.equal(analyse(state, selected, {day: 30}).partial, false);
  assert.equal(analyse({}, '2032-02', {day: 28}).partial, true);
  assert.equal(analyse({}, '2032-02', {day: 29}).partial, false);
});

test('credit-only and missing merchants do not create a false spending driver', () => {
  const state = {transactions: [
    tx('2030-03-09', 'Return', -90, 'Shopping'), tx('2030-03-12', 'Books', 150, 'Shopping'),
    tx('2030-04-12', 'Books', 166, 'Shopping'), tx('2030-04-10', 'Return', -5, 'Shopping')
  ]};
  const [row] = analyse(state, selected).opportunities;
  assert.equal(row.merchant, 'Books');
  assert.equal(row.merchantDelta, 16);
  assert.equal(row.spend, 161);
  assert.match(row.explanation, /\$166 vs \$150/);
});

test('without a positive prior reference or an exceeded limit, there is no inferred cut', () => {
  assert.deepEqual(analyse({}, selected).opportunities, []);
  const state = {transactions: [tx('2030-04-15', 'Cedar', 100)]};
  assert.deepEqual(analyse(state, selected).opportunities, []);
  assert.deepEqual(analyse({...state, budgets: {Social: 110}}, selected).opportunities, []);
  const byLimit = analyse({...state, budgets: {Social: 80}}, selected);
  assert.equal(byLimit.months, 0);
  assert.equal(byLimit.opportunities[0].target, 90);
  assert.equal(byLimit.opportunities[0].merchantDelta, 0);
  assert.deepEqual(analyse({...state, budgets: {Social: 80}}, selected, {day: 15}).opportunities, []);
  assert.throws(() => analyse({}, '2030-13'), RangeError);
});

test('review groups are returned unchanged without counting them as extra experiments', () => {
  const transactions = [
    tx('2030-03-30', 'Netflix', 10, 'Bills'), tx('2030-04-08', 'Netflix', 10, 'Bills'),
    tx('2030-04-11', 'YMCA', 35, 'Health'), tx('2030-04-10', 'Bistro', 12.34, 'Dining'),
    tx('2030-04-11', 'Interest charge', 9, 'Bills'), tx('2030-04-16', 'Interest charge', 90, 'Bills')
  ];
  const result = analyse({transactions}, selected, {day: 12});
  const expected = globalThis.Insights.analyse(transactions, selected, 12);
  for (const key of ['fees', 'small', 'gym', 'recurring']) assert.deepEqual(result[key], expected[key]);
  assert.equal(result.fees.total, 9);
  assert.equal(result.opportunities.length, 0);
});
