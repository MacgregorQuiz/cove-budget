const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../importer.js');
const { parse, flagDuplicates, categorize } = globalThis.Importer;

test('Headerless TD exports recognize debit, credit, payments and e-transfers', () => {
  const input = [
    '10/02/2025,"NO FRILLS, TORONTO",37.19,,1071.02',
    '10/15/2025,PAYROLL DEP,,"1,822.36",2893.38',
    '10/17/2025,TD VISA 421,400.00,,2493.38',
    '10/18/2025,E-TRANSFER SENT,50.00,,2443.38'
  ].join('\r\n');
  const { rows, skipped, warnings } = parse(input, { account: 'Everyday' });
  assert.deepEqual(rows[0], { date: '2025-10-02', account: 'Everyday', amount: 37.19, category: 'Groceries', description: 'NO FRILLS, TORONTO' });
  assert.deepEqual(rows.map(r => r.amount), [37.19, -1822.36, 400, 50]);
  assert.deepEqual(rows.map(r => r.category), ['Groceries', 'Income', 'Transfers', 'Transfers']);
  assert.equal(skipped, 0);
  assert.match(warnings.join(' '), /e-transfers/);
});

test('TD card and reordered 2-column amounts use absolute debit/credit amounts', () => {
  const raw = '2025-02-01,Uber eats,21.55,\n2025-02-02,Payment - Thank You,,125';
  const td = parse(raw, { format: 'td' });
  assert.deepEqual(td.rows.map(r => r.amount), [21.55, -125]);
  assert.deepEqual(td.rows.map(r => r.category), ['Dining', 'Transfers']);
  const reordered = 'Credit,Date,Debit,Transaction Description,Balance\n0,3-Nov-24,-48.00,STARBUCKS,112\n-13.77,4-Nov-24,,STORE,125.77';
  assert.deepEqual(parse(reordered).rows.map(r => r.amount), [48, -13.77]);
});

test('Amex export handles metadata, date selection, double quotes, newlines and refunds', () => {
  const csv = '\uFEFFCard Activity\nDate,Date Processed,Description,Amount,Extended Details,Reference,Card Member\n' +
    '09/02/2025,10/02/2025,"CAFE ""ONE""\nMONTREAL","$1,006.02",extra,A12,Example\n' +
    '15/02/2025,16/02/2025,PAYMENT RECEIVED - THANK YOU,-500,extra,B34,Example\n' +
    '18/02/2025,19/02/2025,COSTCO WHOLESALE,(23.60),extra,C56,Example';
  const { rows, skipped } = parse(csv);
  assert.deepEqual(rows[0], { date: '2025-02-09', account: 'Imported', amount: 1006.02, category: 'Dining', description: 'CAFE "ONE" MONTREAL' });
  assert.deepEqual(rows.map(r => r.amount), [1006.02, -500, -23.6]);
  assert.deepEqual(rows.map(r => r.category), ['Dining', 'Transfers', 'Groceries']);
  assert.equal(skipped, 0);
});

test('Explicit card / bank formats and date orders can override assumptions', () => {
  const input = 'Date,Description,Amount\n02/03/24,Transit,$1.23\n2024-02-29,Refund,1.00CR';
  assert.match(parse(input).warnings.join(' '), /month\/day/);
  for (const format of ['amex', 'card']) {
    const { rows } = parse(input, { format, dateOrder: 'DMY' });
    assert.deepEqual(rows.map(r => r.amount), [1.23, -1]);
    assert.equal(rows[0].date, '2024-03-02');
  }
  assert.equal(parse(input, { dateOrder: 'MDY', format: 'bank' }).rows[0].amount, -1.23);
  assert.equal(parse(input, { dateOrder: 'YMD' }).rows[0].date, '2002-03-24');
  assert.equal(parse(input, { format: 'auto', account: 'American Express' }).rows[0].amount, 1.23);
});

test('Currency, calendar and amount checks skip invalid rows, retaining good data', () => {
  const input = [
    'Transaction Date,Description,Amount (CAD),Currency',
    '2025-02-29,invalid day,-1,CAD',
    '2025-03-01,,1.22,CAD',
    '2025-03-01,missing amount,,CAD',
    '2025-03-01,wrong currency,30,USD',
    '2025-03-01,invalid amount,3.1415,CAD',
    '2025-03-01,too many,columns,2,CAD',
    '2025-03-01,Opening Balance,1012.66,CAD',
    '2025-03-01,Valid,-5,CAD',
    '2025-03-01,"Malformed,1.22,CAD'
  ].join('\n');
  const { rows, skipped, warnings } = parse(input, { format: 'bank' });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].amount, 5);
  assert.equal(skipped, 8);
  assert.match(warnings.join(' '), /non-CAD/);
});

test('Semicolon, quoted currency and tab-delimited exports', () => {
  const source = 'sep=;\nDate;Description;Amount;Type\n"May 2, 2025";Uber;1.234,56;Debit\nMay 3 2025;Refund;0,30;Credit';
  const { rows } = parse(source);
  assert.deepEqual(rows.map(r => r.amount), [1234.56, -0.3]);
  assert.deepEqual(rows.map(r => r.date), ['2025-05-02', '2025-05-03']);
  const tsv = 'Date\tDescription\tWithdrawals\tDeposits\n2024/03/03\tTrain\t23.05\t\n';
  assert.equal(parse(tsv).rows[0]?.amount, 23.05);
});

test('SGML OFX and XML QFX keep local posting date, ignore private fields and use signed TRNAMT', () => {
  const input = 'OFXHEADER:100\r\n<OFX><CURDEF>CAD\r\n<CCACCTFROM><ACCTID>EXAMPLE</CCACCTFROM>\n<BANKTRANLIST>' +
    '<STMTTRN><DTPOSTED>20241231235900[-5:EST]\n<TRNAMT>-12.5000\n<FITID>EXAMPLE1\n<NAME>A &amp; W\n</STMTTRN>' +
    '<STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20250102</DTPOSTED><TRNAMT>252.61</TRNAMT><MEMO>PAYMENT THANK YOU</MEMO></STMTTRN>' +
    '<STMTTRN><TRNTYPE>XFER<DTPOSTED>20250104<TRNAMT>-50<NAME>Online</STMTTRN>' +
    '<STMTTRN><TRNAMT>10</TRNAMT></STMTTRN></BANKTRANLIST></OFX>';
  const { rows, skipped } = parse(input, { account: 'Travel', format: 'card' });
  assert.deepEqual(rows[0], { date: '2024-12-31', description: 'A & W', amount: 12.5, category: 'Dining', account: 'Travel' });
  assert.equal(rows[1].amount, -252.61);
  assert.equal(rows[1].category, 'Transfers');
  assert.equal(rows[2].category, 'Transfers');
  assert.equal(skipped, 1);
  assert.doesNotMatch(JSON.stringify(rows), /EXAMPLE/);
  assert.equal(parse(input.replace('CAD', 'USD')).rows.length, 0);
  assert.equal(parse(input.replace('<OFX>', '<OFX><BANKACCTFROM>')).rows.length, 0);
});

test('Duplicate detection accounts for occurrences, case, spacing and distinct accounts', () => {
  const one = { account: 'Daily Card', amount: 15.54, date: '2026-01-01', description: 'Café - One' };
  const existing = { ...one, description: 'CAFE  ONE', account: 'daily card', category: 'Other' };
  const incoming = [one, { ...one, account: 'Another card' }, one, one, { ...one, amount: -15.54 }];
  assert.deepEqual(flagDuplicates(incoming, [existing, existing]), [true, false, true, false, false]);
  assert.deepEqual(flagDuplicates(incoming), incoming.map(() => false));
});

test('Unknown refunds are not assumed to be wages, and known transfers are not spending', () => {
  assert.equal(categorize('STORE REFUND', -20), 'Other');
  assert.equal(categorize('AMEX BANK OF CANADA', 1000), 'Transfers');
  assert.equal(categorize('TFSA TRANSFER', 300), 'Investments');
  assert.equal(categorize('AMAZON.CA CREDIT', -35), 'Shopping');
  assert.equal(categorize('PRESTO', 15), 'Transport');
  assert.equal(categorize('AIR CANADA', 700), 'Travel');
});

test('Unknown or unsupported files return diagnostics', () => {
  for (const source of ['', '%PDF-1.4', 'PK\x03\x04abc', 'not an export', 'Date,Description,Amount', 'Date,Description,Amount\n26/02/2025,One,2\n02/26/2025,Two,3']) {
    const { rows, warnings } = parse(source);
    assert.equal(rows.length, 0);
    assert.ok(warnings.length > 0);
  }
});
