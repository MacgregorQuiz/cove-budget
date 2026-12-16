'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
for (const file of ['forecast','drivers','payday','insights','trends','checkin']) require('../'+file+'.js');
const {budget,coverage,purchase,little}=Checkin;
const m='2032-03', d='2032-03-18';
const tx=(date,amount,category='Shopping',account='Card A',description='Merchant') =>
  Object.freeze({date,amount,account,description,category});

test('last expense controls the cutoff even with later deposits, future spending and missing accounts',()=>{
  const rows=[
    tx('2032-01-01',26),tx('2032-02-21',100,'Dining','Card C'),
    tx('2032-03-11',20),tx('2032-03-13',-5,'Dining','Card B'),
    tx(d,-2500,'Income'),tx(d,300,'Transfers'),tx('2032-03-21',4000)
  ];
  assert.deepEqual(coverage(rows,m,d),{day:13,last:'2032-03-13',previous:'2032-02',total:3,active:2,partial:true});
  assert.equal(coverage(rows,m,d,'Card A').day,11);
  assert.equal(coverage(rows,m,d,'Card C').last,'');
  assert.equal(coverage(rows,m,d,'Card C').partial,true);
  const {comparison,months}=Trends.series(rows,m,'',{day:31,asOf:d});
  assert.equal(months.at(-1).spend,15);
  assert.equal(comparison.current,15);
  assert.equal(comparison.average,63);
  assert.equal(coverage([],m,d).last,'');
});

test('watch uses the exact limit including rollover, refunds and spending outside budgets',()=>{
  const rows=Object.freeze([tx(d,90),tx(d,-10),tx(d,127,'Social'),tx(d,15,'Travel'),
    tx(d,1000,'Investments'),tx(d,20,'Transfers'),tx(d,-100,'Income'),
    tx('2032-03-19',11),tx('2032-02-10',12)]);
  const limits={Shopping:{base:80,limit:100},Social:{base:130,limit:120},Dining:{base:10,limit:0},Travel:{base:0,limit:0}};
  const b=budget(rows,limits,m,d);
  assert.equal(b.left,-2);
  assert.deepEqual(b.watch.map(x=>[x.name,x.status,x.left]),[['Social','over',-7],['Dining','at',0],['Shopping','near',20]]);
  assert.deepEqual(b.unbudgeted.map(x=>x.name),['Travel']);
  assert.equal(budget([tx(d,79.99)],limits,m,d).items.find(x=>x.name==='Shopping').status,'open');
  assert.equal(purchase(b,null,'Travel',20).category,null);
  assert.equal(purchase(b,null,'Travel',20).month,-22);
  assert.equal(budget([], {Travel:{base:0,limit:0}},m,d).left,null);
});

test('preview keeps budgets and payday cash separate and never changes the plan',()=>{
  const rows=[tx(d,22.01),tx(d,-12)];
  const b=budget(rows,{Shopping:{base:110,limit:110}},m,d);
  const settings={cash:160,buffer:20,commitments:[{name:'Phone',kind:'bill',due:d,amount:30}],asOf:d,next:'2032-03-21'};
  const before=JSON.stringify([b,rows,settings]);
  const pd=Payday.calculate(settings,d);
  assert.deepEqual(purchase(b,pd,'Shopping',50.02),{category:49.97,month:49.97,cash:110,remaining:59.98,daily:19.99});
  assert.equal(purchase(b,Payday.calculate(settings,'2032-03-19'),'Shopping',1).remaining,null);
  const short=Payday.calculate({...settings,cash:25},d);
  assert.equal(purchase(b,short,'Shopping',35).remaining,-60);
  assert.equal(purchase(b,short,'Shopping',35).daily,null);
  for (const value of [0,-1,.001,NaN,Infinity,1e10]) assert.equal(purchase(b,pd,'Shopping',value),null);
  assert.equal(purchase(b,pd,'Unknown',1),null);
  assert.equal(JSON.stringify([b,rows,settings]),before);
});

test('small purchases use strict thresholds, gross spend, matching elapsed days and exclude fees',()=>{
  const rows=[tx(d,5),tx(d,10),tx(d,20),tx(d,-6),tx(d,50),tx(d,13,'Housing'),
    tx(d,10,'Other','Card A','Interest charge'),tx(d,4,'Bills'),tx(d,3,'Transfers'),
    tx('2032-03-21',5),tx('2032-02-04',4),tx('2032-02-24',10),tx('2032-01-07',330)];
  const x=little(rows,m,d);
  assert.deepEqual([x.total,x.count,x.average,x.change],[15,2,2,13]);
  assert.equal(x.total,Insights.analyse(rows,m,18).small.total);
  assert.equal(little(rows,m,d,10).total,5);
  assert.equal(little(rows,m,d,50).total,35);
  assert.equal(x.merchants[0].rows.length,2);
  assert.equal(little([],m,d).average,null);
  assert.throws(()=>little(rows,m,d,99));
});
