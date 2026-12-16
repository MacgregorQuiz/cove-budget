'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
require('../importer.js');
require('../drivers.js');
require('../inbox.js');
const {parse, blank, validate, unmapped, merge, resolve} = Inbox;
const today = '2027-03-02';
const aliases = [{name:'TD Chequing', account:'Everyday'}, {name:'Amex Cobalt', account:'Card A'}];
const plan = () => ({transactions:[], excluded:[], rules:[], inbox:{...blank(), aliases:structuredClone(aliases)},
  salary:10, cash:50, wealth:{accounts:[]}, goals:[]});
const tx = patch => ({date:today, description:'Coffee Shop', amount:6.75, type:'purchase', status:'posted', ...patch});
const account = (transactions = [], name = aliases[0].name, balance = 123.45) => ({name,balance,transactions});
const report = (...accounts) => ({asOf:today, currency:'CAD', accounts});
const one = patch => report(account([tx(patch)]));
const mapped = patch => ({account:'Everyday', date:today, description:'Coffee Shop', amount:6.75, category:'Dining', ...patch});

test('receiver runs standalone, rejects unsupported fields and copies only validated entries', () => {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(require.resolve('../inbox.js'), 'utf8'), context);
  const sample = report(account([tx({description:'  Fresh   coffee '})], 'American Express Gold 2', null),
    account([], 'TD Chequing', -21.19));
  const clean = context.Inbox.parse(sample, today);
  assert.equal(clean.accounts[0].transactions[0].description, 'Fresh coffee');
  assert.equal(sample.accounts[0].transactions[0].description, '  Fresh   coffee ');
  assert.equal(clean.accounts[1].balance, -21.19);
  assert.equal(clean.accounts[0].balance, null);
  for (const bad of [
    null, [], {}, {...sample, currency:'USD'}, {...sample, secret:'x'}, {...sample, asOf:'2027-02-29'},
    {...sample, asOf:'2027-03-03'}, {...sample, asOf:'2027-01-29'}, report(),
    report(account(),account([], 'td chequing')),
    report({...account(),accountId:'x'}),report({...account(), balance:undefined}),
    report({...account(), transactions:null}),report(account(Array(201).fill(tx()))),
    report(account(Array(150).fill(tx())),account(Array(51).fill(tx()),'Amex')),
    report(...Array.from({length:17}, (_,i) => account([], 'TD '+i))),
    ...[1.005,Infinity,NaN,'23',1e9,-1e9].map(x => report(account([], 'TD Credit', x))),
    ...['Bank','TD123','Amex 12345','TD 1234 5678', 'TD\nCard', 'TD <em>', 'TD '+'A'.repeat(58)]
      .map(name => report(account([], name))),
    ...[{flag:'ok'}, {flag:null}, {type:'charge'}, {status:'authorized'}, {address:'somewhere'},
      {date:'2027-02-15'}, {date:'2027-02-30'}, {date:'2027-03-03'}, {date:'2027-3-2'},
      ...['', '  ','x'.repeat(121), 'x\nname', 'TD 1111-2222-3333-4444', 'https://example.org', 'x@example.org',
        'password', '<button>', 'test\u202e'].map(description => ({description})),
      ...[null,0,-1,NaN,Infinity,22.003,1e10,'23'].map(amount => ({amount}))
    ].map(one)
  ]) assert.throws(() => parse(bad, today));
  assert.equal(parse(one({date:'2027-02-16', amount:999999999.99}), today).accounts.length, 1);
});

test('mapping is explicit, one-to-one, and a bad or unmapped report makes zero changes', async () => {
  const state = plan(), before = structuredClone(state);
  const incoming = report(account([tx()]),account([], 'TD Savings'));
  assert.deepEqual(unmapped(state, incoming), ['TD Savings']);
  assert.deepEqual(unmapped(state, report(account([], 'td CHEQUING'))), []);
  await assert.rejects(merge(state, incoming, today), /Match every/);
  await assert.rejects(merge(state, report(account([tx()]),account([tx({amount:-2})], 'Amex Cobalt')), today));
  assert.deepEqual(state, before);
  assert.deepEqual(validate(), blank());
  for (const extra of [{name:'TD Chequing',account:'Different'}, {name:'TD Savings',account:'EVERYDAY'},
    {name:'TD Savings',account:''}]) {
    assert.throws(() => validate({...blank(), aliases:[aliases[0],extra]}));
  }
});

test('only high-confidence posted purchases and refunds count and local merchant rules win', async () => {
  const state = plan();
  state.rules.push({name:'Example Bistro',category:'Social'});
  const payload = report(account([tx(),tx({type:'refund'}),tx({status:'pending',description:'Pizza House',amount:27})]),
    account([tx({description:'Example Bistro',amount:100})], 'Amex Cobalt', 67.80));
  const frozen = structuredClone(payload);
  const summary = await merge(state,payload,today);
  assert.deepEqual(summary, {added:3,skipped:0,pending:1,held:0});
  assert.deepEqual(state.transactions.map(t => [t.account, t.category, t.amount]), [
    ['Everyday','Dining',6.75],['Everyday','Dining',-6.75],['Card A','Social',100]]);
  assert.equal(state.transactions[2].sourceLabel, 'Example Bistro');
  assert.deepEqual(state.inbox.balances.map(b => b.balance), [123.45,67.8]);
  assert.deepEqual(payload, frozen);
  assert.deepEqual(state.wealth, {accounts:[]});
  assert.equal(state.salary, 10); assert.equal(state.cash, 50);
  assert.deepEqual(state.goals, []);
  payload.accounts[0].transactions[2].status = 'posted';
  assert.deepEqual(await merge(state,payload,today), {added:1,skipped:3,pending:0,held:0});
  assert.equal(state.transactions.at(-1).amount, 27);
  assert.deepEqual(state.inbox, validate(JSON.parse(JSON.stringify(state.inbox))));
});

test('unauthorized types, transfer labels, uncertain merchants, flags and large amounts wait for a decision', async () => {
  const state = plan();
  const rows = [tx({type:'payment',description:'Visa payment'}), tx({type:'transfer',description:'Transfer out',amount:2}),
    tx({type:'deposit',description:'Payroll',amount:99}), tx({flag:'unusual',description:'Coffee',amount:24}),
    tx({flag:'duplicate',description:'Restaurant',amount:25}), tx({amount:100.01}),
    tx({description:'Unknown shop', amount:10}),tx({description:'Credit card payment',amount:33})];
  const payload = report(account(rows));
  assert.deepEqual(await merge(state,payload,today), {added:0, skipped:0, pending:0, held:8});
  const held = state.inbox.held;
  assert.deepEqual(held.slice(0,3).map(h => [h.row.category,h.row.amount]), [['Transfers',-6.75],['Transfers',2],['Income',-99]]);
  assert.match(held[3].reason, /unusual/);
  assert.match(held[4].reason, /duplicate/);
  assert.match(held[5].reason, /Over \$100/);
  assert.equal(held[6].row.category,'Other');
  assert.equal(held[7].row.category,'Transfers');
  const [dismiss, approve] = held;
  assert.throws(() => resolve(state, approve.id, 'Bad'));
  assert.throws(() => resolve(state, approve.id, 'Income'));
  assert.equal(resolve(state, dismiss.id, null), true);
  assert.equal(resolve(state, approve.id, 'Transfers'), true);
  assert.equal(resolve(state, approve.id, 'Transfers'), false);
  assert.equal(state.transactions.length, 1);
  assert.equal(state.transactions[0].confirmed, true);
  state.inbox = validate(JSON.parse(JSON.stringify(state.inbox)));
  assert.deepEqual(await merge(state,payload,today), {added:0, skipped:8, pending:0, held:0});
  assert.equal(state.inbox.held.length, 6);
  assert.equal(state.transactions.length, 1);
});

test('concurrent retries, renamed and deleted entries and dismissed holds do not repopulate', async () => {
  const state = plan();
  const payload = one();
  const results = await Promise.all([merge(state,payload,today),merge(state,payload,today)]);
  assert.equal(results.reduce((sum,r) => sum+r.added,0), 1);
  state.transactions[0].description = 'Updated memo';
  assert.equal((await merge(state,one({flag:'duplicate'}),today)).skipped, 1);
  assert.equal(state.transactions[0].description,'Updated memo');
  state.transactions.length = 0;
  assert.equal((await merge(state,one({description:'COFFEE shop'}),today)).skipped, 1);
  const changed = one({amount:150});
  await merge(state, changed,today);
  resolve(state,state.inbox.held[0].id,null);
  assert.equal((await merge(state,changed,today)).skipped, 1);
  assert.equal(state.inbox.held.length, 0);
  assert.equal(state.transactions.length, 0);
});

test('existing and excluded entries stay untouched, ambiguous matches cannot silently inflate spend', async () => {
  for (const [patch, expected] of [
    [{}, 'skipped'], [{description:'coffee SHOP'}, 'skipped'],
    [{description:'Coffee Shop Toronto'}, 'held'], [{description:'Other merchant'}, 'held'],
    [{date:'2027-03-01',postedDate:today}, 'held'], [{date:'2027-02-25'}, 'held'],
    [{account:'Card A'}, 'held'], [{account:'Other card',description:'Other merchant'}, 'added']
  ]) for (const list of ['transactions','excluded']) {
    const state = plan();
    const previous = mapped({...patch,confirmed:true});
    state[list].push(Object.freeze(previous));
    const result = await merge(state,one(),today);
    assert.equal(result[expected], 1, JSON.stringify(patch));
    assert.equal(state[list][0],previous);
  }
  const both = plan();
  const pair = report(account([tx(),tx()]));
  assert.equal((await merge(both,pair,today)).held, 2);
  assert.equal((await merge(both,pair,today)).skipped, 2);
  assert.equal(both.inbox.held.length, 2);
  assert.notEqual(both.inbox.held[0].id,both.inbox.held[1].id);
  const later = plan();
  await merge(later, one(), today);
  assert.deepEqual(await merge(later,pair,today), {added:0,skipped:1,pending:0,held:1});
});

test('balances remain separate and older, missing or same-day values cannot rewrite a snapshot', async () => {
  const state = plan();
  const balances = (asOf,balance) => merge(state,{...report(account([], 'TD Chequing', balance)),asOf},today);
  await balances('2027-03-01',77);
  await balances('2027-02-28',120);
  await balances('2027-03-01',13);
  await balances(today,null);
  assert.equal(state.inbox.balances[0].balance,77);
  await balances(today,0);
  assert.deepEqual(state.inbox.balances,[{...aliases[0],date:today,balance:0}]);
  assert.equal(state.transactions.length,0);
});

test('invalid inbox records cannot be included in unlocked state', async () => {
  const state = plan();
  await merge(state,one({flag:'duplicate'}),today);
  const {held,balances,seen} = state.inbox;
  for (const patch of [{held:null}, {held:[...held,...held]}, {held:[{...held[0],row:{...held[0].row,amount:0}}]},
    {balances:[...balances,...balances]}, {balances:[{...balances[0],balance:'0'}]},
    {seen:[{...seen[0],id:'<bad>'}]}, {seen:[{...seen[0],date:'2026-02-29'}]}]){
    assert.throws(() => validate({...state.inbox,...patch}));
  }
});
