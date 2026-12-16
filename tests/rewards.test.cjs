'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
require('../rates.js');
require('../rewards.js');
const {estimate, validate} = Rewards;

const day = '2033-04-16';
const amex = 'Amex Cobalt', cash = 'Cash Back Visa', debit = 'Chequing';
const row = (date,description,amount,account=amex,category='Bills',extra={}) =>
  ({date,description,amount,account,category,...extra});
const monthly = (name,amount,account,category,extra) => ['01','02','03'].map(m =>
  row('2033-'+m+'-10',name,amount,account,category,extra));
const run = (transactions,rewards,n) => estimate({transactions,rewards},day,n);
const wallet = account => row('2033-03-03','One-off purchase',11,account,'Shopping');
const get = (result,key) => result.items.find(i=>i.key===key);

test('one grouped bill follows the latest payment card without adding this month to observed spend',()=>{
  const transactions=[
    row('2033-01-10','Example  Subscription',20,cash),
    row('2033-02-10','example subscription',20,cash),
    row('2033-03-10',' Example Subscription ',20,cash),
    row('2033-04-10','Example Subscription',20,amex),
    row('2033-04-18','Example Subscription',80,'TD Rewards Visa'),
    row('2032-12-10','Example Subscription',900,amex)
  ];
  const x=run(transactions);
  assert.equal(x.start,'2033-01');
  assert.equal(x.end,'2033-04');
  assert.equal(x.spend,60);
  assert.equal(x.items.length,1);
  const i=x.active[0];
  assert.equal(i.key,'example subscription');
  assert.equal(i.from,'amex');
  assert.equal(i.mixed,true);
  assert.equal(i.rows.length,4);
  assert.equal(i.past.length,3);
  assert.equal(i.monthly,20);
  assert.equal(i.now.earned,240);
  assert.equal(i.best.id,'amex');
  assert.equal(x.moves.length,0);
  assert.equal(x.accounts.some(a=>a.id==='td'),false);
  assert.equal(run(transactions,null,6).spend,960);
});

test('partial refunds reduce spend and TD rounded basis, credits alone never create projected rewards',()=>{
  const x=run([
    ...monthly('Corner store',20.49,'First Class Travel','Shopping'),
    row('2033-03-13','Corner store',-4.60,'First Class Travel','Shopping'),
    row('2033-03-31','Credit only',-3.20,cash,'Shopping'),
    ...monthly('Returned item',18,cash,'Shopping'),
    row('2033-03-11','Returned item',-54,cash,'Shopping')
  ]);
  const store=get(x,'corner store');
  assert.equal(store.spend,56.87);
  assert.equal(store.from,'fc');
  assert.equal(store.now.earned,(20*3-5)*4*2);
  assert.equal(x.spend,53.67);
  assert.equal(x.active.length,1);
  assert.ok(get(x,'returned item').reason);
  assert.equal(x.before,2.2);
});

test('fees, rebates and interest are separate from rewards, repayments, investments and income never earn',()=>{
  const x=run([
    ...monthly('Retail interest',14.52,cash),
    row('2033-03-08','Interest charge',7.55,amex),
    row('2033-03-08','Interest',5,debit),
    row('2033-03-08','Annual fee',120,cash),
    row('2033-03-09','Annual fee rebate',-30,cash),
    row('2033-03-10','Membership fee instalment',12,amex),
    row('2033-03-11','Card payment',400,debit,'Transfers'),
    row('2033-03-12','Payment received',-400,cash,'Transfers'),
    row('2033-03-13','Pay',-1800,debit,'Income'),
    row('2033-03-14','Transfer to savings',150,debit,'Investments'),
    row('2033-03-15','Rent',880,debit,'Housing'),
    row('2033-04-01','Retail interest',200,cash),
    row('2033-03-16','Unmapped purchase',30,'Mystery card','Shopping')
  ]);
  assert.equal(x.ignored.length,1);
  assert.equal(x.interest,51.11);
  assert.equal(x.cards.find(c=>c.id==='cb').fees,90);
  assert.equal(x.cards.find(c=>c.id==='amex').fees,12);
  assert.equal(x.spend,0);
  assert.equal(x.items.length,0);
  assert.equal(x.gain,0);
});

test('infrequent, stale, ambiguous, disputed, variable and unverified debit charges remain outside the projection',()=>{
  const x=run([
    wallet(amex),
    ...monthly('Ebox',19,debit),
    ...monthly('Apple.com/Bill',40,debit),
    ...monthly('Extra purchase',40,amex,'Shopping',{review:'Confirm category'}),
    ...monthly('Hotel booking',65,cash,'Travel'),
    ...monthly('Rogers',30,cash).slice(0,2),row('2033-03-10','Rogers',210,cash),
    ...monthly('Stale purchase',40,cash,'Shopping').map((t,i)=>({...t,date:'2032-1'+i+'-10'})),
    ...monthly('Mixed store',17,cash,'Shopping'),row('2033-03-10','Mixed store',18,amex,'Shopping')
  ],{promo:5},6);
  for(const key of ['one-off purchase','ebox','apple.com/bill','extra purchase','hotel booking','rogers','stale purchase','mixed store']){
    assert.ok(get(x,key)?.reason,key);
  }
  assert.equal(get(x,'rogers').monthly,30);
  assert.equal(x.moves.length,0);
  assert.equal(x.before,0);
  assert.equal(x.after,0);
});

test('eligible domestic dining uses 5×, foreign charges and known acceptance exclusions do not',()=>{
  const x=run([
    wallet(amex),
    ...monthly('Local Cafe',40,cash,'Dining',{sourceLabel:'LOCAL CAFE TORONTO'}),
    ...monthly('Cafe Abroad',45,cash,'Dining',{sourceLabel:'BISTRO PARIS'}),
    ...monthly('No Frills',80,cash,'Groceries',{sourceLabel:'MARKET TORONTO'}),
    ...monthly('Costco',130,cash,'Groceries'),
    ...monthly('Store purchases',12,cash,'Social',{sourceLabel:'RETAIL TORONTO'})
  ]);
  const local=get(x,'local cafe'), abroad=get(x,'cafe abroad'), market=get(x,'no frills');
  assert.equal(local.best.id,'amex');
  assert.equal(local.best.rate,5);
  assert.equal(abroad.canadian,false);
  assert.equal(abroad.options.find(o=>o.id==='amex').rate,1);
  assert.equal(market.candidateIds.includes('amex'),false);
  assert.ok(get(x,'costco').reason);
  assert.equal(get(x,'store purchases').best.rate,1);
});

test('a tier selection changes recurring rewards and preserves differences in native units',()=>{
  const rows=[wallet(cash),...monthly('Software subscription',40,amex)];
  assert.equal(run(rows).gain,0);
  const x=run(rows,{accounts:[{name:cash,id:'ci'}]});
  assert.equal(x.moves.length,1);
  assert.equal(x.moves[0].best.id,'ci');
  assert.equal(x.before,4.8);
  assert.equal(x.after,14.4);
  assert.equal(x.gain,9.6);
  assert.deepEqual(x.net,{MR:-480,TD:0,Aeroplan:0,CAD:14.4});
  assert.equal(run(rows,{accounts:[{name:cash,id:'ci'}],mr:3}).gain,0);
  const y=run(rows,{accounts:[{name:cash,id:'fc'}]});
  assert.deepEqual(y.net,{MR:-480,TD:1920,Aeroplan:0,CAD:0});
  assert.equal(y.gain,4.8);
});

test('merchant overrides can confirm a debit bill, charge a switching fee or opt out of a promo',()=>{
  const rows=monthly('Home service',40,debit);
  const use=(kind,fee,cap=0)=>run(rows,{promo:5,cap,rules:[{name:'home service',kind,fee}]});
  assert.equal(run(rows,{promo:5}).gain,0);
  const x=use('bill',.5);
  assert.equal(x.moves[0].best.id,'promo');
  assert.equal(x.moves[0].best.cost,6);
  assert.equal(x.net.CAD,24);
  assert.equal(x.gain,18);
  assert.equal(use('bill',.5,240).gain,6);
  assert.equal(use('bill',2.5).gain,0);
  assert.equal(use('skip',0).gain,0);
  assert.equal(use('general',0).gain,0);
});

test('select direct streams use a different multiplier from other subscriptions',()=>{
  const x=run([...monthly('Spotify',10,amex),...monthly('Amazon Prime',10,amex)]);
  assert.equal(get(x,'spotify').now.rate,3);
  assert.equal(get(x,'amazon prime').now.rate,1);
  assert.equal(x.before,4.8);
});

test('untrusted settings are validated and estimates neither mutate the plan nor require a network or storage',()=>{
  const prefs=validate({accounts:[{name:'A',id:'fc',unrelated:'extra'}],unrelated:'extra'});
  assert.deepEqual(prefs.accounts,[{name:'A',id:'fc'}]);
  assert.equal('unrelated' in prefs,false);
  for(const bad of [{promo:200},{ap:-1},{cap:Infinity},{rules:[{name:'test',kind:'bill',fee:-1}]},
    {accounts:[{name:'A',id:'promo'}]},{accounts:[{name:'A',id:'__proto__'}]}])assert.throws(()=>validate(bad));
  const plan={transactions:monthly('Family subscription',40,amex),rewards:{promo:5}};
  const original=JSON.stringify(plan);
  const ctx=vm.createContext({plan});
  for(const file of ['rates','rewards']){
    vm.runInContext(fs.readFileSync(require.resolve('../'+file+'.js'),'utf8'),ctx);
  }
  assert.equal(vm.runInContext("Rewards.estimate(plan,'2033-04-16').gain",ctx),19.2);
  assert.equal(JSON.stringify(plan),original);
});
