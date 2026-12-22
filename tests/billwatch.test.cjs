const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
require('../drivers.js');
require('../billwatch.js');
const { detect, validate, blank } = BillWatch;
const charge = (date,amount,description='Stream subscription',account='Card',category='Bills') =>
 Object.freeze({date, amount, description, category, account});
const at = (month,amount,...args) => charge('2034-'+String(month).padStart(2,'0')+'-08',amount,...args);
const asOf='2034-05-20';
test('renewals project one interval, clamp dates and distinguish possible overlaps from stale records',()=>{
 const rows=[
  charge('2033-12-31',12.99,'Netflix'),charge('2034-01-31',12.99,'Netflix'),
  charge('2033-12-30',9,'Crave'),charge('2034-01-30',9,'Crave'),
  charge('2032-04-01',95,'Spotify'),charge('2033-04-01',95,'Spotify'),
  charge('2033-10-05',8,'Netflix','Old'),charge('2033-11-05',8,'Netflix','Old')
 ];
 const {soon,overlaps}=BillWatch.renewals(rows,'2034-02-10');
 assert.deepEqual(soon.map(x=>[x.name,x.due,x.annual]),[
   ['Netflix','2034-02-28',155.88],['Crave','2034-02-28',108],['Spotify','2034-04-01',95]
 ]);
 assert.deepEqual(overlaps.map(g=>[g.name,g.items.length]),[['Video streaming',2]]);
 assert.equal(BillWatch.renewals(rows,asOf).soon.length,0);
});
test('same service on different accounts needs two comparable series and no reversing credit',()=>{
 const rows=['A','B'].flatMap(account=>[at(4,11,'Canva',account),at(5,11,'Canva',account)]);
 assert.equal(BillWatch.renewals(rows,asOf).overlaps[0].items.length,2);
 assert.equal(BillWatch.renewals([...rows,at(5,-11,'Canva','B')],asOf).overlaps.length,0);
});
test('matches individual monthly charges on the same account and keeps the first increase date',()=>{
 const a=at(1,10), b=at(2,10), c=at(3,11.99), d=at(4,11.99);
 const rows=Object.freeze([c,b,a,d,at(4,24,'Stream subscription','Other card'),at(6,64)]);
 const alerts=detect(rows,asOf);
 assert.equal(alerts.length,1);
 const [alert]=alerts;
 assert.equal(alert.name,'Stream Subscription');
 assert.equal(alert.cadence,'monthly');
 assert.equal(alert.current,11.99);
 assert.equal(alert.previous,10);
 assert.equal(alert.change,1.99);
 assert.equal(alert.previousDate,b.date);
 assert.equal(alert.date,c.date);
 assert.equal(alert.rows[0],d);
 assert.equal(detect([a,b,c],asOf)[0].id,alert.id);
 assert.deepEqual(detect(rows,'2034-02-28'),[]);
 assert.deepEqual(detect(rows,asOf,{dismissed:[alert.id]}),[]);
 assert.equal(detect([...rows,at(5,13)],asOf,{dismissed:[alert.id]})[0].change,1.01);
});
test('extra purchases, credits, irregular series, changed account and missing months do not create an alert',()=>{
 for(const rows of [
  [at(1,9), at(2,9), at(2,9)], [at(1,9),at(2,12),at(2,-12)], [at(1,9),at(2,12),at(3,-12)],
  [at(1,9),at(3,12)], [at(1,10),at(2,12,'Stream subscription','Another account')],
  [at(1,9),at(2,12),at(3,9)], [at(1,9),at(2,12),at(3,13)], [at(1,9),charge('2034-02-19',11)],
  [at(1,9),at(2,9.49)], [at(1,60),at(2,61)], [at(1,12),at(2,12)],
  [at(1,9),at(2,11),at(5,12,'Another service')]
 ]) assert.deepEqual(detect(rows,asOf),[]);
 assert.equal(detect([at(1,25),at(2,25.5)],asOf)[0].change,0.5);
});
test('recognizes year-end and annual billing while excluding ordinary expenses and transfers',()=>{
 const rows=[charge('2033-12-31',10,'Netflix'),charge('2034-01-31',10,'Netflix'),charge('2034-02-28',12,'Netflix'),
  charge('2033-04-02',80,'Spotify'),charge('2034-04-01',95,'Spotify')];
 for(const [name,category] of [['Book Store','Bills'],['Metro','Groceries'],['Hydro monthly plan','Bills'],['Rent subscription','Bills'],['Subscription fee','Bills'],['Loan subscription','Bills'],['Netflix','Transfers'],['Spotify','Income'],['Netflix','Investments'],['Netflix','Housing']]){
  rows.push(at(1,10,name,'Card',category),at(2,20,name,'Card',category));
 }
 const alerts=detect(rows,asOf);
 assert.deepEqual(alerts.map(x=>[x.name,x.cadence,x.change]),[['Spotify','annual',15],['Netflix','monthly',2]]);
});
test('old plans start empty and preferences validate without retaining arbitrary fields',()=>{
 assert.deepEqual(validate(),blank());
 assert.deepEqual(validate({custom:['a','a'],ignored:'b'}),{custom:['a'],dismissed:[]});
 assert.throws(()=>validate({custom:[true]}));
 assert.throws(()=>validate({dismissed:'abc'}));
 assert.throws(()=>detect([],'2034-02-31'));
});
test('manual enrollment, review, restore and removal use evidence and keep original purchases',()=>{
 const context={Drivers,today:asOf,state:{billwatch:blank(),transactions:[at(1,4,'Cloud studio'),at(2,5,'Cloud studio')]},
  save(){},modal(...args){thisModal=args},select(){return ''},submit(){return ''},
  btn:()=>'',money:String,table:()=>'',dateLabel:String,esc:String,ic:()=>'',delta:String};
 let thisModal;
 vm.runInNewContext(fs.readFileSync(require.resolve('../billwatch.js'),'utf8'),context);
 const {BillWatch:watch,state}=context;
 const scan=()=>watch.detect(state.transactions,asOf,state.billwatch);
 assert.equal(scan().length,0);
 watch.act('billwatchAdd','');
 thisModal[2]({watchChoice:'0'});
 assert.equal(scan().length,1);
 const key=state.billwatch.custom[0];
 watch.act('billwatchReview',scan()[0].id);
 assert.match(thisModal[1],/comparable monthly charges/);
 watch.act('billwatchToggle',key);
 assert.equal(scan().length,0);
 assert.match(watch.view(),/reviewed changes/);
 watch.act('billwatchToggle',key);
 assert.equal(scan().length,1);
 watch.act('billwatchRemove',key);
 assert.equal(scan().length,0);
 assert.equal(state.transactions.length,2);
});
