const test = require('node:test');
const assert = require('node:assert/strict');
require('../drivers.js');
require('../shifts.js');
const {split} = globalThis.Shifts;
const rows = (...amounts) => amounts.map(amount => Object.freeze({amount, category:'Dining'}));
const effects = r => [r.frequencyEffect, r.ticketEffect, r.refundEffect];
const cents = v => Math.round(v * 100) || 0;

test('more purchases, larger purchases and fewer credits explain net spending', () => {
  const actual = split(rows(25, 30, 35, -5), rows(15, 20, 25, 20, -12, -8), 2);
  assert.deepEqual(actual, {
    current:85, average:30, change:55,
    count:3, avgCount:2, ticket:30, avgTicket:20,
    refunds:5, avgRefunds:10,
    frequencyEffect:20, ticketEffect:30, refundEffect:5
  });
});

test('smaller purchases and extra credits offset an increase in purchase count', () => {
  const r = split(rows(7, 9, 8, -11), rows(16, 14, -2), 1);
  assert.deepEqual(effects(r), [15, -21, -9]);
  assert.equal(r.change, -15);
});

test('no history is distinct from an observed month without a purchase', () => {
  const r = split(rows(10, 20, -4), [], 0);
  assert.equal(r.current, 26);
  assert.equal(r.ticket, 15);
  for (const key of ['average','change','avgCount','avgTicket','avgRefunds', 'frequencyEffect','ticketEffect','refundEffect'])
    assert.equal(r[key], null);
  const first = split(rows(10, 20, -4), [], 2);
  assert.equal(first.avgTicket, null);
  assert.equal(first.average, 0);
  assert.deepEqual(effects(first), [30, 0, -4]);
  const vanished = split([], rows(10, 20, -4), 2);
  assert.equal(vanished.ticket, null);
  assert.deepEqual(effects(vanished), [-15, 0, 2]);
});

test('refunds without purchases do not imply a change in purchase size', () => {
  const r = split(rows(-3), rows(-8, -6), 2);
  assert.deepEqual([r.ticket, r.avgTicket, r.count, r.avgCount], [null, null, 0, 0]);
  assert.deepEqual(effects(r), [0, 0, 4]);
  assert.deepEqual(effects(split([], rows(-0.01), 2)), [0, 0, 0]);
});

test('non-expense rows and invalid amounts are ignored', () => {
  const ignored = ['Income','Investments','Transfers'].map(category => ({category, amount:100}));
  const r = split([...ignored,...rows(0, NaN, Infinity, -11, 30)], [...ignored,...rows(20)], 1);
  assert.deepEqual([r.current, r.average, r.count, r.avgCount], [19, 20, 1, 1]);
  assert.deepEqual(effects(r), [0, 10, -11]);
});

test('the observed denominator includes zero-purchase months and the ticket is weighted by purchase', () => {
  const tx = (date, amount, category = 'Dining') => ({date, amount, category, description:'Example'});
  const series = Drivers.compare([
    tx('2026-01-01', 12), tx('2026-01-05', 6), tx('2026-02-08', 12),
    tx('2026-03-11', 40, 'Social'), tx('2026-03-15', 80),
    tx('2026-04-04', 9), tx('2026-04-06', 15), tx('2026-04-15', 88)
  ], '2026-04', 'Dining', {day:12});
  const r = split(series.rows, series.priorRows, series.months.length);
  assert.deepEqual([r.avgTicket, r.avgCount, r.current, r.average], [10, 1, 24, 10]);
  assert.deepEqual(effects(r), [10, 4, 0]);
  assert.equal(r.change, series.delta);
});

test('fractional purchase and refund averages reconcile to the cent across comparison windows', () => {
  for (const n of [1,2,3,6,12,24,36,60]) {
    for (let i = 0; i < 50; i++) {
      const current = rows(1.99, (i % 7)/100, -i/100);
      const prior = rows(0.07, 0.21, i/100, -(i % 5)/100, -(i*3)/100);
      const r = split(current, prior, n);
      const average = Math.round((28 + i - i%5 - i*3) / n) || 0;
      assert.equal(cents(r.average), average);
      assert.equal(cents(r.change), 199 + i%7 - i - average);
      assert.equal(effects(r).map(cents).reduce((a,b) => a+b, 0), cents(r.change));
    }
  }
});
