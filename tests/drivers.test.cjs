const test = require('node:test');
const assert = require('node:assert/strict');
require('../drivers.js');
const {compare, merchant} = globalThis.Drivers;
const tx = (date, description, amount, category = 'Social', account = 'Card') =>
  Object.freeze({date, description, amount, category, account});

test('merchant normalization removes processor, branch, city and reference noise', () => {
  assert.equal(merchant('SQ *CEDAR BAR #0123 TORONTO ON'), 'Cedar Bar');
  assert.equal(merchant('TST-Cedar Bar Toronto'), 'Cedar Bar');
  assert.equal(merchant('AMZN Mktp CA*A9XC3K7'), 'Amazon');
  assert.equal(merchant('Amazon.ca*XYZ42 866-123-1234'), 'Amazon');
  assert.equal(merchant('Amazon Prime*ABCDEFG'), 'Amazon Prime');
  assert.equal(merchant('Amazon Books'), 'Amazon Books');
  assert.equal(merchant('UBER *EATS'), 'Uber Eats');
  assert.equal(merchant('UBER *TRIP'), 'Uber');
  assert.equal(merchant('LCBO/RAO #0001 TORONTO'), 'LCBO');
  assert.equal(merchant('Toronto Brewing'), 'Toronto Brewing');
  assert.equal(merchant(''), 'Unknown merchant');
});

test('compare splits changes into repeat, new, and disappeared merchants with refunds', () => {
  const entries = [
    tx('2025-09-10', 'Too old', 500), tx('2025-10-01', 'Cedar Bar', 75),
    tx('2025-11-01', 'Supermarket', 20, 'Groceries'), tx('2025-12-05', 'Old venue', 30),
    tx('2026-01-10', 'SQ *CEDAR BAR', 125), tx('2026-01-09', 'New place', 15),
    tx('2026-01-15', 'Cedar Bar TORONTO', -20), tx('2026-02-14', 'Future', 400)
  ];
  const a = compare(entries, '2026-01', 'Social');
  assert.deepEqual(a.months, ['2025-10', '2025-11', '2025-12']);
  assert.deepEqual([a.current, a.average, a.delta, a.count, a.priorCount], [120, 35, 85, 3, 2]);
  assert.deepEqual(a.drivers.map(x => [x.name, x.delta]), [['Cedar Bar',80], ['New Place',15], ['Old Venue',-10]]);
  assert.equal(a.drivers[0].rows[0], entries[4]);
  assert.equal(a.drivers[0].priorRows[0], entries[1]);
  assert.equal(a.drivers[2].count, 0);
});

test('MTD uses equivalent days but counts prior months even when only late purchases occurred', () => {
  const rows = [
    tx('2026-01-02','Food',35,'Groceries','Cash'), tx('2026-01-12','Move',8,'Transfers'),
    tx('2026-01-03','Salary',-1250,'Income'), tx('2026-01-02','Index',300,'Investments'),
    tx('2026-02-01','Place',40), tx('2026-02-20','Place',100), tx('2026-03-25','Place',75),
    tx('2026-04-15','Place',35), tx('2026-04-16','Place',85)
  ];
  const a = compare(rows, '2026-04', '', {day:15,account:'Card'});
  assert.deepEqual(a.months, ['2026-02','2026-03']);
  assert.deepEqual([a.current, a.average, a.delta], [35,20,15]);
  assert.equal(compare(rows,'2026-04','',{day:15}).average,25);
});

test('missing history does not invent a change, lookback is calendar bounded', () => {
  const rows = [tx('2025-05-20','A',25),tx('2025-11-02','B',17),tx('2026-05-01','A',50)];
  const a = compare(rows,'2026-05','Social');
  assert.deepEqual(a.months, []);
  assert.deepEqual([a.current, a.average, a.delta, a.drivers[0].delta], [50,0,0,0]);
  assert.equal(compare(rows,'2026-05','Social',{lookback:6}).average,17);
  assert.equal(compare(rows,'2026-05','Social',{lookback:12}).average,21);
});

test('prior means reconcile to the category cent even for repeating decimals and refunds', () => {
  const rows = [tx('2026-01-01','A',1),tx('2026-02-01','B',1),tx('2026-03-01','C',1),
    tx('2026-03-03','D',-1),tx('2026-04-01','B',1)];
  const a = compare(rows,'2026-04');
  assert.equal(a.average,0.67);
  for (const field of ['average','delta','current']) {
    assert.equal(a.drivers.reduce((s,g) => s + Math.round(g[field]*100),0), Math.round(a[field]*100));
  }
});
