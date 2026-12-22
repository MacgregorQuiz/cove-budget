const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../forecast.js');
require('../drivers.js');
require('../insights.js');
require('../payday.js');

const day='2032-02-27';
const bill=(name,amount,due,kind='bill')=>({name,kind,amount,due});
const input={
  cash:510.12,asOf:day,next:'2032-03-01',buffer:120,cadence:14,
  commitments:[
    bill('Card',75.01,'2032-03-01','debt'),
    bill('Overdue',40,'2032-02-19'),
    bill('Savings',50.10,'2032-02-29','goal'),
    bill('Utilities',90,'2032-03-02')
  ]
};

test('old plans do not infer available cash, even when balances are missing',()=>{
  assert.deepEqual(Payday.validate(),Payday.blank());
  const x=Payday.calculate(undefined,day);
  assert.equal(x.status,'empty');
  assert.equal(x.available,null);
  assert.equal(x.daily,null);
});

test('counts outstanding items through payday, excludes later bills and rounds daily cash down',()=>{
  const before=structuredClone(input);
  const x=Payday.calculate(input,day);
  assert.equal(x.status,'ready');
  assert.equal(x.reserved,165.11);
  assert.equal(x.available,225.01);
  assert.equal(x.shortfall,0);
  assert.equal(x.days,3);
  assert.equal(x.daily,75);
  assert.deepEqual(x.due.map(c=>c.name),['Overdue','Savings','Card']);
  assert.deepEqual(x.later.map(c=>c.name),['Utilities']);
  assert.deepEqual(input,before);
});

test('never reports a negative spending allowance or rolls pay into a low balance',()=>{
  const x=Payday.calculate({...input,cash:-12.33},day);
  assert.equal(x.available,0);
  assert.equal(x.daily,0);
  assert.equal(x.shortfall,297.44);
  const paid=Payday.calculate({...input,cash:435.11,commitments:input.commitments.slice(1)},day);
  assert.equal(paid.available,225.01);
});

test('outdated, future and expired snapshots withhold the spending estimate',()=>{
  for(const [d,status] of [['2032-02-26','stale'],['2032-02-28','stale'],['2032-03-01','expired'],['2032-03-17','expired']]){
    const x=Payday.calculate(input,d);
    assert.equal(x.status,status);
    assert.equal(x.available,null);
    assert.equal(x.daily,null);
    assert.equal(x.shortfall,null);
  }
  assert.equal(Payday.suggestedDate(input,day),'2032-03-01');
  assert.equal(Payday.suggestedDate(input,'2032-03-01'),'2032-03-15');
  assert.equal(Payday.suggestedDate(input,'2032-03-16'),'2032-03-29');
  assert.equal(Payday.suggestedDate({...input,cadence:0},'2032-03-16'),'');
});

test('invalid dates, fractions of cents and malformed entries fail validation',()=>{
  for(const patch of [
    {cash:'500'}, {cash:1.999}, {buffer:-10}, {asOf:'2031-02-29'}, {next:day},
    {next:'2032-03-00'}, {next:'2032-04-31'}, {cadence:1},
    {commitments:[bill('X',10,day,'__proto__')]}, {commitments:[bill('',1,day)]},
    {commitments:[bill('Coffee',0.001,day)]}, {commitments:[bill('Payment',12,'2032-02-30')]},
    {commitments:Array(101).fill(input.commitments[0])}
  ]) assert.throws(()=>Payday.validate({...input,...patch}));
  assert.equal(Payday.validate({...input,secret:'ignore'}).secret,undefined);
  assert.throws(()=>Payday.calculate(input,'not a date'));
});

test('only outstanding contributions are suggested after logging this month',()=>{
  const plan={transactions:[],goals:[{id:'g',name:'Trip',target:100,saved:35,monthly:50}],
    progress:{entries:[{goal:'g',amount:35,date:day}]}};
  assert.equal(Payday.suggestions(plan,day)[0].amount,15);
});

test('suggestions are opt-in without counting imported purchases or forecast contributions twice',()=>{
  const plan={
    payday:input,
    transactions:['2031-12-10','2032-01-10'].map(date=>({date,description:'Netflix',amount:14.99,category:'Bills'})),
    goals:[{name:'Trip',target:120,saved:60,monthly:0,deadline:'2032-03-01'}]
  };
  const before=structuredClone(plan);
  const options=Payday.suggestions(plan,day);
  assert.deepEqual(options,[{name:'Trip',kind:'goal',amount:30},{name:'Netflix',kind:'bill',amount:14.99}]);
  assert.equal(Payday.calculate(plan.payday,day).available,225.01);
  assert.deepEqual(plan,before);
});
