const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../forecast.js');
require('../lifestyle.js');
const {analyse,blank,validate}=globalThis.Lifestyle;
const tx=(month,amount,category='Dining',account='A')=>({date:month+'-10',amount,category,account});
const plan={month:'2032-01',window:3,before:3600,after:4100};

test('the two windows match and exclude uncompleted months and non-expenses',()=>{
 const rows=[
  tx('2031-10',501.19),tx('2031-11',599.98),tx('2031-12',610.02),
  tx('2032-01',950),tx('2032-02',640),tx('2032-02',-30),tx('2032-02',50,'Housing'),
  tx('2032-01',-5200,'Income'),tx('2032-01',800,'Investments'),tx('2032-01',200,'Transfers'),
  tx('2032-03',1),tx('2032-04',290)
 ];
 const r=analyse(rows,plan,'2032-03');
 assert.deepEqual(r.before,['2031-11','2031-12']);
 assert.deepEqual(r.after,['2032-01','2032-02']);
 assert.deepEqual(r.spend,{before:605,after:805,change:200});
 assert.deepEqual(r.flexible,{before:605,after:780,change:175});
 assert.equal(r.payChange,500);
 assert.equal(r.spentPct,40);
 assert.equal(r.remainingChange,300);
 assert.equal(r.retainedPct,60);
 assert.equal(r.coverageVaries,false);
 assert.equal(r.drivers[0].category,'Dining');
 assert.equal(r.drivers[0].change,175);
 assert.equal(r.newRows.length,4);
});

test('gaps stop matching and different sets of accounts trigger a warning',()=>{
 const rows=[tx('2031-10',95),tx('2031-11',-300,'Income'),tx('2031-12',10),tx('2032-01',30,'Shopping','B'),tx('2032-02',22)];
 const r=analyse(rows,plan,'2032-04');
 assert.equal(r.count,1);
 assert.equal(r.coverageVaries,true);
 assert.equal(r.spend.change,20);
 assert.equal(analyse(rows.filter(t=>!t.date.startsWith('2031-12')),plan,'2032-04').count,0);
 const pending=analyse(rows,plan,'2032-01');
 assert.equal(pending.count,0);
 assert.equal(pending.remainingChange,undefined);
 assert.equal(pending.payChange,500);
});

test('a pay decrease, a flat rate, saving more than a raise, and a shortfall remain distinct',()=>{
 const rows=[tx('2031-12',600),tx('2032-01',500)];
 const r=analyse(rows,plan,'2032-02');
 assert.equal(r.retainedPct,120);
 assert.equal(r.spentPct,-20);
 assert.equal(r.remainingChange,600);
 const over=analyse([...rows,tx('2032-01',700,'Social')],plan,'2032-02');
 assert.equal(over.retainedPct,-20);
 assert.equal(over.remainingChange,-100);
 const flat=analyse(rows,{...plan,after:plan.before},'2032-02');
 assert.equal(flat.retainedPct,null);
 assert.equal(flat.remainingChange,100);
 const lower=analyse(rows,{...plan,after:3333},'2032-02');
 assert.equal(lower.remainingChange,-167);
 assert.equal(lower.spentPct,null);
});

test('a timeline date does not supply pay, and recent spending is available without a raise',()=>{
 const rows=['2031-10','2031-11','2031-12','2032-01','2032-02','2032-03'].map(m=>tx(m,50));
 const events=[{month:'2031-12',type:'promotion',amount:86000},{month:'2032-01',type:'bonus',amount:1300},{month:'2032-04',type:'raise',amount:3}];
 const copy=structuredClone(events);
 const r=analyse(rows,undefined,'2032-04',events);
 assert.equal(r.mode,'timeline');
 assert.equal(r.pivot,'2031-12');
 assert.equal(r.count,2);
 assert.equal(r.payChange,null);
 assert.equal(r.remainingChange,null);
 assert.deepEqual(events,copy);
 const recent=analyse(rows,blank(),'2032-04');
 assert.equal(recent.mode,'recent');
 assert.equal(recent.pivot,'2032-01');
 assert.equal(recent.count,3);
 assert.equal(recent.retainedPct,null);
 assert.equal(analyse([],blank(),'2032-04').count,0);
});

test('plan validation drops unknown data and rejects invalid pay, months and windows',()=>{
 assert.deepEqual(validate(undefined),blank());
 assert.deepEqual(validate({...plan,extra:'unused'}),plan);
 for(const x of [null,{...plan,month:'2032-13'},{...plan,window:2},{...plan,before:null},{...plan,after:Infinity},{...plan,before:-5},{...plan,month:''}]){
  assert.throws(()=>validate(x));
 }
});
