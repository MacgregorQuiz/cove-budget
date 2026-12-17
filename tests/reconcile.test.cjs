'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
require('../reconcile.js');
require('../drivers.js');
require('../importer.js');
require('../inbox.js');
const {merge} = Reconcile;
const date = '2027-03-02';
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const row = (n, extra) => ({id:id(n), date, description:'Shop ' + n, amount:n + 0.25,
  account:'Everyday', category:'Shopping', ...extra});
const goal = n => ({id:id(n), name:'Savings ' + n, target:1000, monthly:10, saved:0, type:'savings'});
const event = n => ({id:id(n), type:'bonus', month:'2027-04', amount:n * 100});
const plan = () => ({
  cash:100, salary:48000, rate:70, bonus:0, bonusMonth:12, bonusRate:55,
  budgets:{Dining:100, Shopping:25}, transactions:[], excluded:[], goals:[], events:[], rules:[],
  progress:{pin:'', entries:[], weeks:[]}, wealth:{accounts:[]},
  inbox:{...Inbox.blank(), aliases:[{name:'TD Chequing', account:'Everyday'}]}
});
const copies = b => [structuredClone(b), structuredClone(b)];
const rejects = (b,l,r) => {
  assert.equal(merge(b,l,r), null);
  assert.equal(merge(b,r,l), null);
};

test('merges independent settings, modules, optional properties and category limits without sharing references', () => {
  const b = {...plan(), landing:'2027-03', transactions:[row(1)]};
  const [l,r] = copies(b);
  l.cash = 0;
  delete l.landing;
  l.budgets.Dining = 50;
  r.budgets.Shopping = 0;
  r.salary = 55000;
  r.wealth.accounts.push({name:'Savings'});
  r.note = 'Imported';
  const snapshot = structuredClone([b,l,r]);
  const out = merge(b,l,r);
  const expected = {...r, cash:0, budgets:{Dining:50, Shopping:0}};
  delete expected.landing;
  assert.deepEqual(out, expected);
  assert.ok(!Object.hasOwn(out, 'landing'));
  out.transactions[0].amount++;
  out.budgets.Shopping++;
  out.wealth.accounts[0].name = 'Changed';
  assert.deepEqual([b,l,r], snapshot);
});

test('same edits coalesce, incompatible choices anywhere abort the whole merge', () => {
  const b = plan(), [l,r] = copies(b);
  l.cash = r.cash = 50;
  l.budgets.Dining = r.budgets.Dining = 55;
  r.progress = {entries:[], weeks:[], pin:''};
  assert.deepEqual(merge(b,l,r), l);
  rejects(b,l,{...r, cash:99});
  rejects(b,l,{...r, budgets:{...r.budgets, Dining:110}});
  l.wealth.accounts.push({name:'One'});
  r.wealth.accounts.push({name:'Two'});
  rejects(b,l,r);
});

test('independent edits, additions and deletions preserve all surviving rows and their order', () => {
  const b = {...plan(), transactions:[row(1),row(2),row(3)], excluded:[row(5)],
    goals:[goal(8),goal(9)], events:[event(10),event(11)]};
  const [l,r] = copies(b);
  l.transactions.shift();
  l.transactions[0].category = 'Health';
  r.transactions[2].amount = 25;
  l.transactions.push(row(4),row(6));
  r.transactions.push(row(6),row(7));
  l.excluded[0].category = 'Dining';
  r.excluded.push(row(12));
  l.goals[0].monthly = 20;
  r.goals.push(goal(16));
  l.events.push(event(17));
  r.events[1].amount = 3000;
  const out = merge(b,l,r);
  assert.deepEqual(out.transactions, [l.transactions[0],r.transactions[2],row(4),row(6),row(7)]);
  assert.deepEqual(out.excluded, [l.excluded[0],row(12)]);
  assert.deepEqual(out.goals, [l.goals[0],goal(9),goal(16)]);
  assert.deepEqual(out.events, [event(10),r.events[1],event(17)]);
  assert.deepEqual(merge(b,r,l), out);
});

test('same-ID divergent edits, deletion vs edit, and movements between ledger sections conflict', () => {
  const b = {...plan(), transactions:[row(1),row(2)]};
  const [l,r] = copies(b);
  l.transactions[0].category = 'Travel';
  r.transactions[0].amount++;
  rejects(b,l,r);
  r.transactions.shift();
  rejects(b,l,r);
  r.excluded.push(row(1));
  rejects(b,l,r);
  rejects(b,{...l, transactions:[row(2)]},r);
  assert.deepEqual(merge(b,b,r), r);
  assert.deepEqual(merge(b,r,r), r);
  assert.deepEqual(merge(b,r,{...b,cash:5}), {...r,cash:5});
});

test('exclusion of opposite duplicates cannot remove both purchases, and existing repeats are preserved', () => {
  const b = {...plan(), transactions:[row(1),row(1,{id:id(2)})]};
  const [l,r] = copies(b);
  l.excluded.push(l.transactions.shift());
  r.excluded.push(r.transactions.pop());
  rejects(b,l,r);
  assert.deepEqual(merge(b,{...b,cash:0},{...b,salary:1}).transactions, b.transactions);
  rejects(b,l,{...b,transactions:[...b.transactions,row(1,{id:id(3)})]});
});

test('different IDs cannot silently double-count a plausible match, including a posting date or statement reference', () => {
  const b = plan(), l = {...b, transactions:[row(1,{description:'Coffee Shop', statementRef:'csv:'+'f'.repeat(64)})]};
  for (const other of [
    row(1,{id:id(8), description:'  COFFEE  shop ', category:'Dining'}),
    row(1,{id:id(2), date:'2027-03-01', postedDate:date, description:'Changed'}),
    row(1,{id:id(2), account:'Other', sourceLabel:'Coffee Shop'}),
    row(2,{statementRef:l.transactions[0].statementRef})
  ]) {
    rejects(b,l,{...b, transactions:[other]});
    rejects(b,l,{...b, excluded:[other]});
  }
  const credit = {...l.transactions[0], id:id(9), amount:-1.25};
  assert.equal(merge(b,l,{...b,transactions:[credit]}).transactions.length,2);
});

test('goal references and order-dependent pay changes stay consistent', () => {
  const b = {...plan(),goals:[goal(1)]};
  const [l,r] = copies(b);
  l.goals = [];
  r.progress.pin = id(1);
  rejects(b,l,r);
  r.progress.pin = '';
  r.progress.entries.push({id:id(3),goal:id(1),amount:10,date});
  rejects(b,l,r);
  rejects(b,{...b,events:[{...event(4),type:'promotion'}]},
    {...b,events:[{...event(5),type:'raise'}]});
  const list = [event(1), event(2), event(3)];
  rejects({...b,events:list}, {...b,events:[list[1],list[0],list[2]]}, {...b,events:[list[2],list[0],list[1]]});
});

async function delivery(s) {
  const purchase = {date, description:'Coffee Shop', amount:6.75, type:'purchase', status:'posted'};
  await Inbox.merge(s,{asOf:date, currency:'CAD', accounts:[{name:'TD Chequing', balance:100,
    transactions:[purchase,{...purchase,description:'Pizza House',amount:150}]}]},date);
}

test('identical daily deliveries keep one posted and one held entry alongside independent changes', async () => {
  const b = plan(), [l,r] = copies(b);
  await Promise.all([delivery(l), delivery(r)]);
  l.cash++;
  r.transactions.push(row(3));
  const out = merge(b,l,r);
  assert.deepEqual(out, {...r,cash:l.cash});
  assert.equal(out.transactions.length, 2);
  assert.equal(out.inbox.held.length, 1);
  assert.equal(out.inbox.seen.length, 2);
  assert.deepEqual(merge(b,{...b,cash:0},r), {...r,cash:0});
  const skipped = structuredClone(r);
  skipped.transactions.shift();
  rejects(b,l,skipped);
});

test('posted vs held, held vs independently added, and approval vs skip cannot collide', async () => {
  const b = plan(), [l,r] = copies(b);
  await Promise.all([delivery(l), delivery(r)]);
  const held = l.inbox.held[0];
  r.inbox.held = [];
  r.transactions.push(held.row);
  rejects(b,l,r);
  rejects(b,l,{...b, transactions:[{...held.row,id:id(2)}]});
  const [approved,skipped] = copies(l);
  Inbox.resolve(approved,held.id,'Dining');
  Inbox.resolve(skipped,held.id,null);
  rejects(l,approved,skipped);
  const legacy = structuredClone(approved);
  legacy.transactions.at(-1).id = id(4);
  rejects(l,legacy,skipped);
  rejects(l,legacy,{...legacy,transactions:[legacy.transactions[0], {...legacy.transactions[1],id:id(5)}]});
  assert.deepEqual(merge(l,legacy,{...l,cash:0}), {...legacy,cash:0});
  assert.deepEqual(merge(l,skipped,skipped), skipped);
});

test('rejects ambiguous or unsafe identifiers and never writes through prototype keys', () => {
  const b = plan();
  for (const k of ['__proto__','constructor','prototype']) {
    rejects(b,b,{...b,[k]:{polluted:true}});
    rejects(b,b,{...b,budgets:{[k]:{polluted:true}}});
    rejects(b,b,{...b,transactions:[row(2,{id:k})]});
  }
  rejects(b,b,{...b,transactions:[row(1),row(1)]});
  rejects(b,b,{...b,transactions:[row(1)],excluded:[row(1)]});
  assert.equal({}.polluted, undefined);
});
