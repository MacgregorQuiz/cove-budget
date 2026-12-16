const {test} = require('node:test');
const assert = require('node:assert/strict');
require('../drivers.js');
require('../forecast.js');
require('../trends.js');
const {series, pace} = globalThis.Trends;
const tx = (date, amount, category = 'Social', account = 'Card') =>
  Object.freeze({date, amount, category, account, description: 'Example venue'});

test('calendar gaps differ from observed zero-spend months and refund-only months', () => {
  const rows = Object.freeze([
    tx('2031-10-12', -12.55), tx('2031-11-09', 17, 'Groceries'),
    tx('2031-12-01', -100, 'Income'), tx('2031-12-03', 200, 'Investments'),
    tx('2031-12-04', 50, 'Transfers'), tx('2031-12-05', 0),
    tx('2032-01-15', 19.99), tx('2032-01-04', -7.02), tx('2032-01-20', 22)
  ]);
  const {months, comparison} = series(rows, '2032-01', 'Social');
  assert.deepEqual(months.map(m => [m.month, m.observed, m.spend, m.purchases, m.averagePurchase, m.refunds]), [
    ['2031-10', true, -12.55, 0, null, 12.55], ['2031-11', true, 0, 0, null, 0],
    ['2031-12', false, null, null, null, null], ['2032-01', true, 34.97, 2, 21, 7.02]
  ]);
  assert.equal(months[3].rows[0], rows[6]);
  assert.equal(months[3].spend, comparison.current);
  assert.equal(comparison.average, -6.27);
  assert.deepEqual(comparison.months, ['2031-10', '2031-11']);
  assert.equal(series(rows, '2032-01').months[1].spend, 17);
});

test('account coverage precedes category and day filters and ignores out-of-window accounts', () => {
  const rows = [
    tx('2030-12-01', 200, 'Social', 'Older'), tx('2031-01-31', 5),
    tx('2031-02-15', 22), tx('2031-02-27', 8, 'Dining', 'Cash'),
    tx('2031-03-01', 12, 'Social', 'Cash'), tx('2031-04-15', 45), tx('2031-04-16', 13),
    tx('2031-05-01', 1, 'Social', 'Future')
  ];
  const full = series(rows, '2031-04', 'Social');
  assert.deepEqual(full.months.map(m => m.accounts), [1, 2, 1, 1]);
  assert.deepEqual(full.months.map(m => m.partial), [true, false, true, true]);
  const opts = {account: 'Card', day: 15};
  const {months, comparison} = series(rows, '2031-04', 'Social', opts);
  assert.deepEqual(months.map(m => m.spend), [0, 22, null, 45]);
  assert.deepEqual(months.map(m => m.partial), [true, true, false, true]);
  assert.deepEqual([comparison.current, comparison.average, comparison.delta], [45, 11, 34]);
  assert.deepEqual(months.slice(0, -1).flatMap(m => m.rows), comparison.priorRows);
  assert.deepEqual(months.at(-1).rows, comparison.rows);
  const {points} = pace(rows, '2031-04', 'Social', opts);
  assert.equal(points.length, 15);
  assert.deepEqual(points.at(-1), {day: 15, spend: 45, average: 11});
});

test('all supported lookbacks include their oldest month and reconcile to merchant attribution', () => {
  const selected = '2035-03';
  const rows = Array.from({length: 62}, (_, i) =>
    tx(globalThis.Forecast.monthAdd(selected, -i) + '-04', (i + 1) / 100));
  for (const lookback of [3, 6, 12, 24, 36, 60]) {
    const {months, comparison} = series(rows, selected, 'Social', {lookback});
    assert.equal(months.length, lookback + 1);
    assert.equal(months[0].rows[0], rows[lookback]);
    assert.equal(months.at(-1).month, selected);
    assert.deepEqual(months.slice(0, -1).map(m => m.month), comparison.months);
    const total = months.slice(0, -1).reduce((s, m) => s + Math.round(m.spend * 100), 0);
    assert.equal(comparison.average, Math.round(total / lookback) / 100);
    const {points} = pace(rows, selected, 'Social', {lookback});
    assert.equal(points.at(-1).average, comparison.average);
    assert.equal(points.at(-1).spend, comparison.current);
  }
});

test('daily cumulative means carry forward shorter months and allow a refund to lower the curve', () => {
  const rows = [
    tx('2032-01-31', 6), tx('2032-02-01', 10), tx('2032-02-29', 5),
    tx('2032-03-01', 9.99), tx('2032-03-30', -1.25)
  ];
  const {points} = pace(rows, '2032-03');
  assert.equal(points.length, 31);
  assert.deepEqual(points[0], {day: 1, spend: 9.99, average: 5});
  assert.deepEqual(points[28], {day: 29, spend: 9.99, average: 7.5});
  assert.deepEqual(points[29], {day: 30, spend: 8.74, average: 7.5});
  assert.deepEqual(points[30], {day: 31, spend: 8.74, average: 10.5});
  const feb = pace(rows, '2032-02', '', {day: 29}).points;
  assert.equal(feb.length, 29);
  assert.equal(feb.at(-1).average, 0);
  // In a full-month comparison the last point includes January 31.
  assert.equal(pace(rows, '2032-02').points.at(-1).average, 6);
  assert.equal(pace([], '2033-02').points.length, 28);
  assert.equal(pace([], '2100-02').points.length, 28);
  assert.equal(series(rows, '2032-02', '', {day: 29}).months.at(-1).partial, false);
});

test('empty data leaves gaps in both curves and avoids invented prior averages', () => {
  const rows = [tx('2030-01-01', 5), tx('2030-01-02', NaN), tx('invalid', 30)];
  assert.deepEqual(pace([], '2030-02', '', {day: 1}).points, [{day: 1, spend: null, average: null}]);
  assert.deepEqual(pace(rows, '2030-01').points.at(-1), {day: 31, spend: 5, average: null});
  assert.deepEqual(pace(rows, '2030-02').points.at(-1), {day: 28, spend: null, average: 5});
  assert.throws(() => series([], '2030-13'), RangeError);
  assert.throws(() => pace([], '2030-00'), RangeError);
});
