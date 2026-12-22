'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
for(const name of ['forecast','drivers','rewards','deals'])require('../'+name+'.js');
const {blank,validate,review,preview}=Deals;
const tx=(date,description,amount,category='Shopping',account='Example card')=>
  Object.freeze({date,description,amount,category,account});
const find=(m,id)=>m.programs.find(d=>d.id===id);
const today='2026-12-16';

test('minimum spend, fees and capped discounts can reverse a nominal saving',()=>{
  assert.deepEqual(preview({original:14,minimum:20,discount:5,fees:1.25}),
    {extra:6,reduction:5,cost:16.25,benefit:-2.25});
  assert.deepEqual(preview({original:29.99,minimum:30,type:'percent',discount:25,cap:5,fees:1}),
    {extra:.01,reduction:5,cost:26,benefit:3.99});
  assert.equal(preview({original:10.05,discount:10,type:'percent'}).benefit,1.01);
  assert.equal(preview({original:9,discount:100,fees:9}).benefit,0);
  for(const patch of [{original:0},{original:'9'},{discount:0},{type:'percent',discount:101},
    {type:'points'},{fees:-1},{cap:NaN},{discount:Infinity},{minimum:.001}]){
    assert.throws(()=>preview({original:10,discount:2,...patch}));
  }
});

test('old plans, settings and savings history validate without retaining unknown fields',()=>{
  assert.deepEqual(validate(),blank());
  const event={id:'abc-123',name:'Market',date:'2028-02-29',cents:591};
  const v={...blank(),pins:['go','go'],first:'recent',hidden:['checks','checks'],history:[{...event,other:'ignored'}]};
  const clean=validate(v);
  assert.deepEqual(clean,{pins:['go'],first:'recent',focus:true,hidden:['checks'],history:[event]});
  assert.deepEqual(validate(JSON.parse(JSON.stringify(clean))),clean);
  assert.notEqual(clean.history[0],v.history[0]);
  for(const patch of [{pins:['<bad>']},{first:'constructor'},{hidden:['unknown']},{history:null},{history:[event,event]},
    ...[{date:'2027-02-29'},{name:'  '},{cents:0},{cents:1.1},{id:'!'}].map(r=>({history:[{...event,...r}]}))]){
    assert.throws(()=>validate({...v,...patch}));
  }
});

test('public offers respect date boundaries and link only to fixed HTTPS destinations',()=>{
  const catalog=date=>review({transactions:[]},date);
  const m=catalog(today);
  assert.equal(m.observed,0);
  assert.equal(new Set(m.programs.map(d=>d.id)).size,m.programs.length);
  assert.ok(m.programs.every(d=>!d.why&&new URL(d.url).protocol==='https:'));
  assert.equal(find(catalog('2026-12-15'),'nofrills-holiday'),undefined);
  assert.ok(find(m,'nofrills-holiday'));
  assert.ok(find(catalog('2026-12-31'),'nofrills-holiday'));
  assert.equal(find(catalog('2027-01-01'),'nofrills-holiday'),undefined);
  assert.equal(find(catalog('2028-01-01'),'cobalt-groceries'),undefined);
});

test('only prior calendar months count, with credits netted and source references intact',()=>{
  const buy=tx('2026-10-01','AMZN *Example',26.70),credit=tx('2026-12-31','Amazon',-4.19);
  const transactions=Object.freeze([buy,credit,tx('2026-09-30','Amazon',345),tx('2027-01-01','Amazon',100),
    tx('2027-02-01','Amazon',500),tx('2026-11-03','Amazon',0),
    ...['Income','Transfers','Investments'].map(k=>tx('2026-11-13','Amazon',42,k))]);
  const m=review({transactions},'2027-01-07'),a=find(m,'amazon');
  assert.deepEqual([m.start,m.end,m.observed],['2026-10','2026-12',2]);
  assert.deepEqual([a.why,a.count,a.spend],['merchant',1,22.51]);
  assert.equal(a.rows.length,2);
  assert.equal(a.rows[0],buy);
  assert.equal(a.rows[1],credit);
  assert.equal(find(review({transactions:[credit]},'2027-01-07'),'amazon').why,'');
});

test('merchant purchases exclude pass charges and remain distinct from a category suggestion',()=>{
  const rows=[tx('2026-11-01','PC Express',28,'Groceries'),tx('2026-11-04','Uber * Eats',12,'Dining'),
    tx('2026-11-06','Amazon.ca',15),tx('2026-11-07','Local store',5,'Groceries')];
  const passes=['PC Express Pass','Uber Direct Pass','Uber Pass','Uber One','Amazon Prime','Amazon Music','Amazon.ca Prime'];
  const m=review({transactions:[...rows,...passes.map(n=>tx('2026-11-02',n,7,'Bills'))]},today);
  for(const [id,i] of [['nofrills-holiday',0],['pcoptimum',0],['uber-eats',1],['aeroplan-uber',1],['amazon',2]]){
    assert.deepEqual(find(m,id).rows,[rows[i]]);
  }
  assert.equal(find(m,'weekly').why,'category');
  assert.equal(find(m,'weekly').spend,33);
});

test('recent account labels suggest benefits, with manual card selections taking precedence',()=>{
  const account='Cobalt';
  const transactions=[tx(today,'Shop',12,'Shopping',account),tx('2026-12-23','Shop',21,'Shopping','TD First Class Travel')];
  const m=review({transactions},today);
  assert.equal(find(m,'cobalt-groceries').why,'card');
  assert.equal(find(m,'cobalt-groceries').spend,0);
  assert.equal(find(m,'travel-credit').why,'');
  const override=review({transactions,rewards:{accounts:[{name:account,id:'fc'}]}},today);
  assert.equal(find(override,'cobalt-groceries').why,'');
  assert.equal(find(override,'travel-credit').why,'card');
});

test('bill alerts compare stable baselines to the final net month and ignore gaps and small increases',()=>{
  const bills=(a,b,z)=>[a,b,z].flatMap((n,i)=>n==null?[]:[tx(['2026-09-03','2026-10-03','2026-11-03'][i],'Example ISP',n,'Bills')]);
  const credit=tx('2026-11-28','Example ISP',-2,'Bills');
  const rows=[...bills(39,41,52),credit];
  const notices=transactions=>review({transactions},today).notices;
  const [alert]=notices(rows);
  assert.deepEqual([alert.kind,alert.typical,alert.value,alert.delta],['bill',40,50,10]);
  assert.deepEqual(alert.rows,rows);
  for(const triple of [[39,41,49.99],[100,100,124],[10,40,110],[40,null,100]]){
    assert.deepEqual(notices(bills(...triple)),[]);
  }
});

test('gym checks require two different providers active in both recent months',()=>{
  const gym=(date,name)=>tx(date,name,12,'Health');
  const rows=[gym('2026-10-15','Fit 4 Less'),gym('2026-11-15','Fit4Less'),gym('2026-10-01','YMCA')];
  assert.deepEqual(review({transactions:rows},today).notices,[]);
  rows.push(gym('2026-11-01','YMCA'));
  const [notice]=review({transactions:rows},today).notices;
  assert.deepEqual([notice.kind,notice.value,notice.rows.length],['gym',48,4]);
});
