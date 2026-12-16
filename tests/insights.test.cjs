const test = require('node:test');
const assert = require('node:assert/strict');
require('../drivers.js');
require('../insights.js');
const {analyse} = globalThis.Insights;
const tx = (date, description, amount, category = 'Other') =>
  Object.freeze({date, description, amount, category, account: 'Card'});
const current = (description, amount, category) => tx('2027-01-09', description, amount, category);

test('charges and credits reconcile to financial fees without including ordinary services', () => {
  const charges = [
    current('Interest charge on purchases', 14.59, 'Bills'), current('Annual card fee', 110),
    current('Annual fee rebate', -100), current('Cash advance fee', 2.17),
    current('LOAN INTEREST', 6.14), current('Interest reversal', -0.5),
    current('AMEX membership fee', 10), current('Loan fee', 4), current('Overdraft protection fee', 5)
  ];
  const rows = [...charges, current('Online service charge', 3, 'Bills'),
    current('Fit4Less membership fee', 12, 'Health'), current('Cloud annual fee', 40, 'Bills'),
    current('Monthly phone service fee', 10, 'Bills'), current('Delivery fee', 8),
    current('Interest earned', -2), current('Overdraft fee', 24, 'Transfers')];
  const {fees} = analyse(rows, '2027-01');
  assert.deepEqual(fees, {total: 51.4, rows: charges});
  assert.equal(fees.rows[0], rows[0]);
});

test('small purchases are gross charges below $20 with the current day included', () => {
  const small = [current('Cafe', 0.1, 'Social'), current('Market', '0.20'), current('Bus', 19.99)];
  const rows = [...small, current('Cafe', -0.1), current('Internet', 10, 'Bills'),
    current('Rent', 10, 'Housing'), current('Purchase interest', 11), current('Store', 20),
    current('Store', 0), current('Store', NaN), current('Adjustment', 6, 'Income'),
    current('Transfer', 4, 'Transfers'), current('Investment', 3, 'Investments'),
    tx('2027-01-10', 'Later', 9), tx('2026-12-30', 'Past', 9), tx('2027-02-01', 'Future', 9)];
  const result = analyse(rows, '2027-01', 9);
  assert.deepEqual(result.small, {total: 20.29, rows: small});
  assert.equal(result.small.rows[1], small[1]);
  assert.deepEqual(analyse(rows, '2027-01', 8), {
    fees: {total: 0, rows: []}, recurring: [], small: {total: 0, rows: []}, gym: {total: 0, rows: []}
  });
});

test('gym totals reflect recognized charges and refunds through the selected day', () => {
  const gym = [current('Fit4Less #13', 12.10), current('YMCA', 15.20), current('YMCA', -1.30),
    current('GoodLife Fitness', 42), current('Planet Fitness', 20, 'Health')];
  const rows = [...gym, current('Fitness equipment', 200), current('Gymshark', 60),
    current('YMCA', 20, 'Transfers'), tx('2027-01-10', 'YMCA', 20),
    tx('2026-12-30', 'YMCA', 20), tx('2027-02-01', 'YMCA', 20)];
  assert.deepEqual(analyse(rows, '2027-01', 9).gym, {total: 88, rows: gym});
});

test('repeat candidates use normalized merchants, net monthly sums and consecutive calendar months', () => {
  const first = current('SQ *YMCA #007', 35), credit = current('YMCA', -3);
  const stream = current('Spotify', 10, 'Entertainment');
  const rows = Object.freeze([
    first, credit, tx('2026-12-10', 'YMCA #007', 31), tx('2026-11-10', 'YMCA', 30),
    tx('2026-10-10', 'YMCA', 31), tx('2027-01-22', 'YMCA', 500),
    stream, tx('2026-12-10', 'Spotify', 10.01), tx('2026-11-10', 'Spotify', 50),
    tx('2026-12-09', 'OpenAI', 20), tx('2026-11-09', 'OpenAI', 20),
    current('Netflix', 10), tx('2026-11-09', 'Netflix', 10),
    current('Bell Mobility', 90), tx('2026-12-09', 'Bell Mobility', 40),
    current('Enbridge', 60), current('Enbridge', -60), tx('2026-12-09', 'Enbridge', 60)
  ]);
  const {recurring} = analyse(rows, '2027-01', 9);
  assert.deepEqual(recurring, [
    {name: 'YMCA', total: 32, rows: [first, credit], months: 3, typical: 31},
    {name: 'Spotify', total: 10, rows: [stream], months: 2, typical: 10.01}
  ]);
  assert.equal(recurring[0].rows[1], credit);
});

test('repeat matching excludes everyday purchases, rent, debt, transfers, and fees', () => {
  const rows = [
    ['Amazon', 'Shopping'], ['Uber Eats', 'Dining'], ['Local Bistro', 'Social'],
    ['Supermarket', 'Groceries'], ['Dentist', 'Health'], ['Rent', 'Housing'],
    ['Loan instalment', 'Bills'], ['Line of credit', 'Bills'], ['Rent', 'Bills'],
    ['Netflix', 'Transfers'], ['Spotify', 'Investments'], ['OpenAI', 'Income'],
    ['ATM fee', 'Bills'], ['Credit card payment', 'Bills'], ['', 'Bills'],
    ['North Utilities', 'Bills']
  ].flatMap(([name, category]) => [current(name, 12, category), tx('2026-12-09', name, 12, category)]);
  assert.deepEqual(analyse(rows, '2027-01').recurring.map(x => x.name), ['North Utilities']);
  assert.throws(() => analyse(rows, '2027-13'), RangeError);
});
