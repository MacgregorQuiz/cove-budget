const test=require('node:test');
const assert=require('node:assert/strict');
require('../drivers.js');
require('../weekly.js');
const {analyse,reminder}=globalThis.Weekly;
const row=(date,amount,category='Dining',description='Cafe',account='Main')=>Object.freeze({date,amount,category,description,account});

test('Monday turnover selects the previous completed week even over a year boundary',()=>{
 const w=analyse([], '2032-01-05');
 assert.equal(w.start,'2031-12-29');
 assert.equal(w.end,'2032-01-04');
 assert.equal(w.days.length,7);
 assert.equal(w.spend,null);
 assert.equal(w.average,null);
 assert.equal(w.change,null);
 assert.equal(w.activeOffset,null);
 assert.equal(analyse([],'2032-01-04').start,'2031-12-22');
 assert.equal(analyse([],'2032-01-05',1).start,'2031-12-22');
 assert.throws(()=>analyse([],'2031-02-29'));
 assert.throws(()=>analyse([],'2032-01-05',-1));
});

test('reported spend nets refunds, purchases count once and transfers and cash flows stay separate',()=>{
 const a=row('2031-12-29',45.29);
 const transactions=Object.freeze([a,row('2031-12-29',5.15),row('2032-01-04',-17.99),
  row('2032-01-04',120,'Transfers'),row('2032-01-04',-75,'Income'),row('2032-01-04',45,'Investments'),
  row('2032-01-05',50),row('2032-01-11',250)]);
 const w=analyse(transactions,'2032-01-05');
 assert.equal(w.spend,32.45);
 assert.equal(w.purchases,50.44);
 assert.equal(w.refunds,17.99);
 assert.equal(w.income,75);
 assert.equal(w.invested,45);
 assert.equal(w.lastPurchase,'2032-01-05');
 assert.equal(w.days[0].rows[0],a);
 assert.deepEqual(w.days.map(x=>x.spend),[50.44,null,null,null,null,null,-17.99]);
 assert.equal(w.categories[0].lead.name,'Cafe');
});

test('four prior active weeks skip gaps and include zeroes for other categories',()=>{
 const w=analyse([
   row('2031-11-10',950),row('2031-11-17',10),row('2031-11-24',4,'Bills','Power','Extra'),
   row('2031-12-08',12),row('2031-12-15',10),row('2031-12-23',500,'Transfers'),
   row('2031-12-29',43,'Dining','Cafe #22'),row('2032-01-03',3,'Dining','Supper')
 ],'2032-01-06');
 assert.deepEqual(w.priorWeeks,['2031-12-15','2031-12-08','2031-11-24','2031-11-17']);
 assert.equal(w.spend,46);
 assert.equal(w.average,9);
 assert.equal(w.change,37);
 assert.equal(w.categories[0].average,8);
 assert.equal(w.categories[0].lead.name,'Cafe');
 assert.equal(w.categories[0].lead.change,35);
 assert.equal(w.categories[1].change,-1);
 assert.equal(w.missingAccounts,1);
});

test('the latest active shortcut skips unfinished weeks and missing periods',()=>{
 const x=[row('2031-12-16',50),row('2032-01-05',20)];
 const w=analyse(x,'2032-01-06');
 assert.equal(w.activeOffset,2);
 assert.equal(w.spend,null);
 assert.equal(w.change,null);
 assert.equal(analyse(x,'2032-01-06',2).spend,50);
});

test('the optional local reminder is a private, recurring Monday event with a generic link',()=>{
 const ics=reminder('2032-01-06',new Date('2032-01-06T10:20:00Z'));
 assert.match(ics,/DTSTART:20320112T080000\r\n/);
 assert.match(ics,/RRULE:FREQ=WEEKLY;BYDAY=MO/);
 assert.match(ics,/CLASS:PRIVATE/);
 assert.match(ics,/URL:https:\/\/cove-budget\.vercel\.app\/#weekly/);
 assert.ok(ics.split('\r\n').every(line=>line.length<=75));
 assert.doesNotMatch(ics,/ATTENDEE|ORGANIZER|mailto|\$/);
});
