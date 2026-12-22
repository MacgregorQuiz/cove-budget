const test=require('node:test');
const assert=require('node:assert/strict');
require('../forecast.js');
require('../payday.js');
require('../cashflow.js');

const today='2032-01-30';
const bill={name:'Phone',kind:'bill',amount:150,due:'2032-01-31',monthly:31};
const base=()=>({
  payday:{asOf:today,next:'2032-02-01',cash:300,buffer:100,cadence:14,commitments:[bill]},
  flow:{pay:500,daily:0,history:[]},funds:[],transactions:[]
});
test('90 days preserve day 31 after leap February and include the third paycheque',()=>{
 const s=base(),rows=Cashflow.calendar(s,today);
 assert.equal(rows.length,90);
 assert.deepEqual(rows.filter(r=>r.bills.length).map(r=>r.date),['2032-01-31','2032-02-29','2032-03-31']);
 assert.equal(rows.filter(r=>r.pay&&r.date.startsWith('2032-02')).length,3);
 assert.equal(rows.at(-1).balance,335000); // 300 opening + 7 deposits of 500 − 3 bills of 150
 assert.equal(Cashflow.calendar(s,'2032-01-31').length,0);
 assert.equal(Cashflow.calendar({...s,flow:Cashflow.blank()},today).length,0);
});
test('a purchase must preserve every later low including before payday deposits',()=>{
 const s=base(),rows=Cashflow.calendar(s,today);
 assert.equal(Cashflow.affordable(rows,100,50).date,today);
 assert.equal(Cashflow.affordable(rows,100,50.01).date,s.payday.next);
 assert.equal(Cashflow.affordable(rows,100,4000),null);
 s.payday.cash=249.99;
 s.payday.next=bill.due;
 assert.equal(Cashflow.affordable(Cashflow.calendar(s,today),100,1),null);
});
test('daily spending and later reserves come out before incoming cash',()=>{
 const s=base();
 s.flow.daily=1.23;
 s.funds=[{amount:1200,saved:0,due:'2032-12',start:'2032-01'}];
 s.goals=[{target:0,type:'investment',monthly:20}];
 const r=Cashflow.calendar(s,today)[2];
 assert.equal(r.reserve,12000);
 assert.equal(r.low,2631);
 assert.equal(r.balance,52631);
});
test('past due monthly bills remain outstanding until confirmed',()=>{
 const p=base().payday;
 p.asOf='2032-03-01';p.next='2032-03-31';
 assert.equal(Payday.calculate(p,p.asOf).reserved,450);
});
test('matching distinguishes changed amounts and skips already linked payments',()=>{
 const s=base();
 const t={amount:140,category:'Bills',description:'PHONE wireless',date:today};
 s.transactions=[t,{...t,amount:-140},{...t,billMatched:true},{...t,category:'Transfers'},{...t,date:'2032-01-01'}];
 const matches=Cashflow.matches(s,today);
 assert.equal(matches.length,1);
 assert.equal(matches[0].same,false);
 assert.equal(matches[0].t,t);
});
test('history excludes annual payments and applies one ceiling across split payments in any order',()=>{
 const s=base();
 s.funds=[{id:'a',amount:1200,due:'2032-01',start:'2031-02',saved:0}];
 const t={date:today,category:'Bills',fundId:'a'};
 s.transactions=[{...t,amount:700,fundCap:1200},{...t,amount:500,fundCap:600},{date:today,amount:50,category:'Dining'}];
 for(let i=0;i<2;i++){
  assert.deepEqual(Cashflow.actual(s,{month:'2032-01'}),{spend:50,pay:null});
  s.transactions.reverse();
 }
});
test('net spending differences use the original category estimates and skip transfers',()=>{
 const s=base();
 s.transactions=[['Dining',110],['Dining',-5],['Transfers',500],['Income',-900]].map(([category,amount])=>({category,amount,date:today}));
 const actual=Cashflow.actual(s,{month:'2032-01',targets:{Dining:80,Shopping:50}});
 assert.deepEqual(actual,{pay:900,spend:105,changes:[{category:'Shopping',difference:-50},{category:'Dining',difference:25}]});
});
test('manual pay schedules cannot imply a 90-day gap and equal prices alone cannot match annual bills',()=>{
 const s=base();
 s.payday.cadence=0;
 assert.deepEqual(Cashflow.calendar(s,today),[]);
 s.funds=[{id:'x',name:'Insurance',amount:500,saved:0,start:'2031-02',due:'2032-01'}];
 s.transactions=[{date:today,category:'Shopping',description:'Other',amount:500}];
 assert.equal(Cashflow.matches(s,today).length,0);
 s.transactions[0].description='Insurance';
 assert.equal(Cashflow.matches(s,today)[0].b.fund,true);
});
test('reject duplicate saved baselines, invalid dates and sub-cent inputs',()=>{
 const h={month:'2032-01',date:today,spend:200,pay:500,basis:'budget'};
 for(const history of [[h,h],[{...h,date:'2032-01-32'}],[{...h,pay:1.001}]])
   assert.throws(()=>Cashflow.validate({...base().flow,history}));
});
