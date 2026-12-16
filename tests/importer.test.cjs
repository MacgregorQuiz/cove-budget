const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../importer.js');
const { parse, flagDuplicates, categorize, prepare, matchRows } = globalThis.Importer;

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

test('bank references remain local fingerprints and distinguish two identical purchases', async () => {
  const file = [
    'Date,Description,Amount,Reference,Account ending',
    '2030-08-12,Cafe,3.50,private-one,0009',
    '2030-08-12,Cafe,3.50,private-two,0009',
    '2030-08-12,Cafe,3.50,private-two,0009',
    '2030-08-12,Cafe,-3.50,private-two,0009'
  ].join('\n');
  const { rows } = parse(file, { format:'amex' });
  assert.doesNotMatch(JSON.stringify(rows), /private-|0009/);
  await prepare(rows);
  assert.doesNotMatch(JSON.stringify(rows), /private-/);
  assert.match(rows[0].statementRef, /^csv:[0-9a-f]{64}$/);
  assert.notEqual(rows[0].statementRef, rows[1].statementRef);
  assert.deepEqual(matchRows(rows).map(x=>x.kind), ['new','new','exact','new']);
  assert.deepEqual(matchRows([rows[0],rows[1]], [rows[1]]).map(x=>x.kind), ['new','exact']);
  assert.equal(matchRows([rows[3]], [rows[1]])[0].kind, 'new');
  assert.equal(matchRows([{...rows[1],description:'Renamed'}], [rows[1]])[0].kind, 'review');
});

test('OFX references are scoped to the account and cross-format posting dates prompt review', async () => {
  const file = '<OFX><CURDEF>CAD<STMTTRN><DTUSER>20300131<DTPOSTED>20300202<FITID>private-value<NAME>FOOD MARKET<TRNAMT>-25.35</STMTTRN></OFX>';
  const first = await prepare(parse(file,{account:'Card A'}).rows);
  const next = await prepare(parse(file,{account:'Card A'}).rows);
  assert.doesNotMatch(JSON.stringify(first), /private-value/);
  assert.equal(first[0].date, '2030-01-31');
  assert.equal(first[0].postedDate, '2030-02-02');
  assert.equal(matchRows(next, first)[0].kind, 'exact');
  assert.equal(matchRows([{...next[0],account:'Card B'}], first)[0].kind, 'new');
  const csv = await prepare(parse('Date,Description,Amount\n2030-02-02,Food Market,-25.35',{account:'Card A'}).rows);
  assert.equal(matchRows(csv,first)[0].kind,'review');
  assert.equal(matchRows(first,csv)[0].kind,'review');
  assert.equal(matchRows([{...csv[0],date:'2030-02-03'}],first)[0].kind,'new');
});

test('overlap checks consume existing occurrences once and keep distinct merchants, accounts and credits', () => {
  const row = {account:'Amex Cobalt',date:'2030-08-01',description:'Coffee stand',amount:4.75};
  const alias = {...row,account:'American Express Cobalt Card'};
  const batch = [alias,row,row,{...row,description:'Lunch counter'},{...row,account:'Amex Gold'},{...row,amount:-4.75}];
  assert.equal(matchRows([alias],[row])[0].kind,'review');
  assert.deepEqual(matchRows(batch,[row]).map(x=>x.kind), ['new','exact','new','new','new','new']);
  assert.deepEqual(matchRows([row,row]).map(x=>x.kind), ['new','new']);
});

test('posting matches cannot steal an exact match from another row in the same file', async () => {
  const source = 'Date,Date Processed,Description,Amount\n2030-02-28,2030-03-02,Cafe,6.50';
  const existing = await prepare(parse(source).rows);
  const fresh = {...existing[0],date:'2030-03-02'};
  assert.equal(matchRows([fresh],existing)[0].kind,'review');
  assert.deepEqual(matchRows([fresh,existing[0]],existing).map(x=>x.kind),['new','exact']);
});

test('a repeated line without references stays reviewable rather than silently dropping a purchase', () => {
  const input = 'Date,Description,Amount\n2030-08-01,Cafe,7.99\n2030-08-01,Cafe,7.99';
  const res = parse(input,{format:'card'});
  assert.equal(res.rows.length,2);
  assert.match(res.warnings.join(' '),/number of separate purchases/);
  assert.deepEqual(matchRows(res.rows).map(x=>x.kind),['new','new']);
  assert.deepEqual(matchRows(res.rows,res.rows.slice(0,1)).map(x=>x.kind),['exact','new']);
});

test('explicit calendar order wins over a guess and pending rows never inflate spending', () => {
  const file = 'Date (DD/MM/YYYY),Description,Amount,Status,Account Number\n' +
    '01/02/2030,Market,15,Pending,0001\n01/02/2030,Market,15,Posted,0001';
  const res = parse(file,{format:'card'});
  assert.equal(res.rows.length,1);
  assert.equal(res.skipped,1);
  assert.equal(res.rows[0].date,'2030-02-01');
  assert.match(res.warnings.join(' '),/pending or unposted/);
  assert.equal(parse(file.replace('Posted,0001','Posted,0002')).rows.length,0);
});

test('categorization uses explicit transfers and avoids broad guesses from the word bar', () => {
  const file = 'Date,Description,Amount,Transaction Type\n2030-08-15,Online Cafe,-20,XFER';
  assert.equal(parse(file).rows[0].category,'Transfers');
  assert.equal(categorize('Coffee Bar',8),'Dining');
  assert.equal(categorize('Costco Gas Bar',48),'Transport');
  assert.equal(categorize('Social Media',59),'Other');
  assert.equal(categorize('Brewery',14),'Social');
  assert.equal(categorize('LCBO',17),'Social');
});

test('earlier plans can contain a shortened label, which needs review without merging distinct purchases',()=>{
  const a={date:'2030-04-02',amount:42,description:'Old label',account:'One'};
  const b={...a,description:'Revised merchant'};
  assert.equal(matchRows([b],[a])[0].kind,'new');
  assert.equal(matchRows([b],[a],true)[0].kind,'review');
  assert.equal(matchRows([b],[{...a,priorCategory:'Other'}])[0].kind,'review');
  assert.deepEqual(matchRows([b,a],[a],true).map(x=>x.kind),['new','exact']);
  assert.equal(matchRows([b],[{...a,imported:true}],true)[0].kind,'new');
  assert.equal(matchRows([b],[{...a,imported:true,sourceLabel:b.description}])[0].kind,'review');
  assert.equal(matchRows([{...b,amount:-42}],[a],true)[0].kind,'new');
  assert.equal(matchRows([{...b,account:'Two'}],[a],true)[0].kind,'new');
});
test('passes, memberships and interest are distinct from rides and retail purchases',()=>{
  for(const label of ['Lime*Prime','Uber One','PC Express Pass','Amazon Prime','Retail interest'])
    assert.equal(categorize(label,8),'Bills');
  assert.equal(categorize('Town Snack Bar',5),'Dining');
});
