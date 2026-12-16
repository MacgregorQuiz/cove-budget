const test=require('node:test');
const assert=require('node:assert/strict');
require('../wealth.js');
const {validate,blank,timeline,payoff}=globalThis.Wealth;
const make=(id,kind,...rows)=>({id,name:'Account '+id,kind,balances:rows.map(([date,amount])=>({date,amount}))});
const asset=make('one','cash',['2024-03-01',253.11],['2024-02-29',100.05]);
const liability=make('two','credit',['2024-03-02',198.95],['2024-03-10',0]);

test('missing wealth leaves existing plans intact and validation creates clean records',()=>{
 assert.deepEqual(validate(),blank());
 const clean=validate({accounts:[{...asset,extra:'unused',apr:9},{...liability,apr:0,payment:65}]});
 assert.equal(clean.accounts[0].balances[0].date,'2024-02-29');
 assert.equal(asset.balances[0].date,'2024-03-01');
 assert.equal(clean.accounts[0].extra,undefined);
 assert.equal(clean.accounts[0].apr,null);
 assert.equal(clean.accounts[1].apr,0);
 assert.equal(clean.accounts[1].payment,65);
 assert.deepEqual(validate(clean),clean);
});

test('validation rejects invalid dates, duplicates, negative amounts and unsafe fields',()=>{
 const invalid=[
   make('n','cash',['2023-02-29',30]),make('n','cash',['2024-01-01',10],['2024-01-01',15]),
   make('n','cash',['2024-01-01',-1]),make('n','cash',['2024-01-01',0.001]),
   make('n','loan',['2024-01-01',Infinity]),make('n','constructor',['2024-01-01',1]),
   {...liability,apr:-1},{...liability,payment:0},{...liability,payment:'99'},
   {...liability,id:'bad|key'},{...liability,name:''},{...liability,balances:[]}
 ];
 for(const a of invalid) assert.throws(()=>validate({accounts:[a]}));
 assert.throws(()=>validate({accounts:[asset]},'2024-02-29'));
 assert.throws(()=>validate({accounts:[asset,{...liability,id:asset.id}]}));
 assert.throws(()=>validate({accounts:[asset,{...liability,name:' ACCOUNT   one '}]}));
});

test('net worth replaces balances, tracks mixed dates and recognizes paid-off debts',()=>{
 const w=validate({accounts:[asset,liability,make('three','investment',['2024-03-02',22.02])]});
 assert.deepEqual(timeline(w),[
   {date:'2024-02-29',assets:100.05,debt:0,net:100.05,coverage:1,updated:1},
   {date:'2024-03-01',assets:253.11,debt:0,net:253.11,coverage:1,updated:1},
   {date:'2024-03-02',assets:275.13,debt:198.95,net:76.18,coverage:3,updated:2},
   {date:'2024-03-10',assets:275.13,debt:0,net:275.13,coverage:3,updated:1}
 ]);
 assert.equal(timeline({accounts:[liability]})[0].net,-198.95);
 assert.deepEqual(timeline(blank()),[]);
});

test('payoff applies rounded interest and a final smaller payment',()=>{
 assert.deepEqual(payoff(1000,12,510),{status:'projected',months:2,interest:15,total:1015,finalPayment:505});
 assert.deepEqual(payoff(100,0,30),{status:'projected',months:4,interest:0,total:100,finalPayment:10});
 assert.deepEqual(payoff(1000,12,10),{status:'insufficient',firstInterest:10});
 assert.equal(payoff(0,null,null).status,'paid');
 assert.equal(payoff(100,null,20).status,'incomplete');
 assert.equal(payoff(100,0,null).status,'incomplete');
 assert.equal(payoff(100,0,.01).status,'long');
});
