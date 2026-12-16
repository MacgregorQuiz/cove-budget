const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const script = fs.readFileSync(require.resolve('../rolls.js'),'utf8');
const context = vm.createContext({});
vm.runInContext(script,context);
const {blank,validate,forMonth}=context.Rolls;
const rule = {start:'2030-11',mode:'surplus',cap:null};
const row = (month,amount,category='Social')=>({date:month+'-10',amount,category});
const fresh = transactions=>({budgets:{Social:100,Groceries:250},rolls:{Social:{...rule}},transactions});
const result = (plan,month='2031-02',now='2031-02')=>JSON.parse(JSON.stringify(forMonth(plan,month,now)));

test('old plans are opt-in, validated rules exclude unknown fields and bad inputs fail closed',()=>{
 assert.deepEqual(Object.keys(validate(undefined)),[]);
 assert.notEqual(blank(),blank());
 const copy=validate({Social:{...rule,extra:'unused'}});
 assert.equal(copy.Social.extra,undefined);
 assert.notEqual(copy.Social,rule);
 for(const input of [null,[],{Transfers:rule},{Social:{...rule,start:'2031-13'}},{Social:{...rule,cap:0}},{Social:{...rule,cap:'too much'}},{Social:{...rule,mode:'x'}},JSON.parse('{"__proto__":{}}')]){
  assert.throws(()=>validate(input));
 }
 const source=fresh([row('2031-01',10)]);
 delete source.rolls;
 assert.deepEqual(result(source).Social,{base:100,carry:0,limit:100});
});

test('surplus carries across a year, refunds net against purchases and edits do not double count',()=>{
 const source=fresh([row('2030-10',10),row('2030-11',60.08),row('2030-12',100.15),row('2031-01',120.75),row('2031-01',-6.55)]);
 const before=structuredClone(source);
 assert.deepEqual(result(source,'2030-11').Social,{base:100,carry:0,limit:100});
 assert.equal(result(source,'2030-12').Social.carry,39.92);
 assert.equal(result(source,'2031-01').Social.carry,39.77);
 assert.deepEqual(result(source).Social,{base:100,carry:25.57,limit:125.57});
 assert.deepEqual(result(source).Groceries,{base:250,carry:0,limit:250});
 assert.deepEqual(result(source),result(source));
 assert.deepEqual(source,before);
 source.transactions.push(row('2031-01',50));
 assert.equal(result(source).Social.carry,0);
 source.transactions[0].amount=5;
 source.rolls.Social.start='2031-02';
 assert.equal(result(source).Social.carry,0);
});

test('caps apply to the balance, overspending may reduce availability to zero, base stays independent',()=>{
 const source=fresh([row('2030-11',10),row('2030-12',30),row('2031-01',170)]);
 source.rolls.Social={...rule,mode:'signed',cap:50};
 assert.equal(result(source,'2030-12').Social.carry,50);
 assert.equal(result(source,'2031-01').Social.carry,50);
 assert.deepEqual(result(source).Social,{base:100,carry:-20,limit:80});
 source.transactions[2].amount=300;
 assert.deepEqual(result(source).Social,{base:100,carry:-100,limit:0});
 source.budgets.Social=0;
 assert.deepEqual(result(source).Social,{base:0,carry:0,limit:0});
});

test('empty, transfer-only, deposit-only, refund-only and future months never manufacture carry',()=>{
 for(const filler of [[],[row('2030-12',15,'Transfers')],[row('2030-12',12,'Investments')],[row('2030-12',-700,'Income')],[row('2030-12',-15)]]){
  const source=fresh([row('2030-11',10),...filler,row('2031-01',85)]);
  assert.equal(result(source,'2031-01').Social.carry,0);
  assert.equal(result(source,'2031-02').Social.carry,15);
  assert.equal(result(source,'2031-03').Social.carry,0);
 }
 const source=fresh([row('2030-12',20,'Groceries'),row('2031-01',22,'Groceries'),row('2031-01',-30)]);
 assert.equal(result(source).Social.carry,200);
 assert.equal(result(source,'2031-02','2031-01').Social.carry,0);
});

test('configured rule editor and turn-off flow preserve other categories and transactions',()=>{
 const data=fresh([row('2031-01',80)]);
 const ui=vm.createContext({state:data,month:'2031-02',current:'2031-02',expenses:Object.keys(data.budgets),
  add:()=> '2030-12',select:()=>'',field:()=>'',num:()=>'',badge:()=>'',btn:()=>'',submit:()=>'',esc:s=>s,
  mName:s=>s,money:n=>'$'+n,delta:n=>String(n),save(){},modal(title,body,submit){ui.commit=submit}});
 vm.runInContext(script,ui);
 const {act,view}=ui.Rolls;
 assert.match(view(),/Monthly rollovers/);
 act('rollsAdd');
 ui.commit({rollCategory:'Groceries',start:'2031-01',rollMode:'surplus',cap:'80'});
 assert.equal(data.rolls.Groceries.cap,80);
 assert.match(view(),/2031-02 limit/);
 act('rollsEdit','Groceries');
 ui.commit({start:'2031-01',rollMode:'signed',cap:''});
 assert.equal(data.rolls.Groceries.cap,null);
 assert.equal(data.rolls.Groceries.mode,'signed');
 act('rollsRemove','Groceries');
 assert.ok(data.rolls.Groceries);
 ui.commit();
 assert.equal(data.rolls.Groceries,undefined);
 assert.equal(data.rolls.Social.start,rule.start);
 assert.equal(data.transactions.length,1);
});
