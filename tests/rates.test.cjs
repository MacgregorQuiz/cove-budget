'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('../rates.js');
const {cards, quote} = Rates;
const cfg = Object.freeze({mr:1, td:.5, ap:1, promo:5, cap:0});

test('each product exposes a named currency and a distinct earn schedule', () => {
  const kinds = ['general','dining','grocery','fuel','rides','transit','stream','bill','travel','air'];
  const schedules = {
    amex:[1,5,5,2,2,2,3,1,1,1], cb:[.5,.5,1,1,.5,1,1,1,.5,.5],
    ci:[1,1,3,3,1,3,3,3,1,1], fc:[2,6,6,2,2,6,4,4,2,2],
    td:[1,3,3,1,1,3,2,2,1,1], ap:[1,1,1.5,1.5,1,1,1,1,1,1.5],
    vip:[1.25,1.5,1.5,1.5,1.5,1.5,1.25,1.25,1.5,2],
    debit:[0,0,0,0,0,0,0,0,0,0], promo:[0,0,0,0,0,0,5,5,0,0]
  };
  for (const [id,schedule] of Object.entries(schedules)) {
    assert.ok(cards[id].short && cards[id].name);
    assert.deepEqual(kinds.map(kind => quote(id,kind,100,cfg).rate), schedule, id);
  }
  assert.deepEqual(['amex','ci','fc','vip'].map(id=>quote(id,'bill',10,cfg).unit),
    ['MR','CAD','TD','Aeroplan']);
});

test('dining and grocery share the Cobalt monthly limit, other bonuses remain separate', () => {
  const dining = quote('amex','dining',2000,cfg);
  const used = Object.freeze(dining.next);
  const grocery = quote('amex','grocery',750,cfg,used);
  assert.equal(dining.bucket,grocery.bucket);
  assert.equal(grocery.earned, (500*5 + 250)*12);
  assert.equal(grocery.value,330);
  assert.equal(grocery.capped,true);
  assert.equal(used[grocery.bucket],24000);
  assert.equal(grocery.next[grocery.bucket],33000);
  assert.equal(quote('amex','grocery',500,cfg,used).capped,false);
  assert.equal(quote('amex','stream',100,cfg,grocery.next).earned,3600);
  assert.equal(quote('amex','bill',100,cfg,grocery.next).earned,1200);
});

test('billing and streaming share TD capacity without using other card limits', () => {
  for (const [id,cap,bonus,base] of [['ci',15000,3,1],['cb',5000,1,.5],['fc',25000,4,2],['td',5000,2,1]]) {
    const billing = quote(id,'bill',(cap-300)/12,cfg);
    const streaming = quote(id,'stream',100,cfg,billing.next);
    assert.equal(billing.bucket,streaming.bucket);
    assert.equal(streaming.capped,true);
    assert.equal(streaming.earned, (300*bonus + 900*base)/(cards[id].unit==='CAD'?100:1));
    assert.equal(quote(id,'grocery',100,cfg,streaming.next).capped,false);
    assert.equal(quote(id==='cb'?'ci':'cb','bill',100,cfg,streaming.next).capped,false);
  }
});

test('Aeroplan combined cap pays base rates on overflow and respects the point assumption', () => {
  for(const [id,cap,base,air] of [['ap',80000,1,1.5],['vip',100000,1.25,2]]){
    const used = quote(id,'fuel',(cap-400)/12,cfg).next;
    const result = quote(id,'air',100,{ap:1.5},used);
    assert.equal(result.earned,air*400 + base*800);
    assert.equal(result.value,result.earned*.015);
    assert.equal(result.capped,true);
    assert.equal(quote(id,'grocery',100,cfg,result.next).earned,1200*base);
  }
});

test('hypothetical cash back requires an explicit rate and stops at the selected cap', () => {
  assert.equal(quote('promo','bill',100).value,0);
  assert.equal(quote('promo','bill',100,cfg).value,60);
  const limited = {...cfg,cap:550};
  const bill = quote('promo','bill',40,limited);
  const stream = quote('promo','stream',20,limited,bill.next);
  assert.equal(bill.value,24);
  assert.equal(stream.value,3.5);
  assert.equal(stream.capped,true);
  assert.equal(quote('promo','bill',75,limited,stream.next).value,0);
});

test('only TD points use per-purchase rounding inputs, and debit and credits earn nothing', () => {
  assert.equal(quote('fc','dining',15.37,cfg,{},16).earned,1152);
  assert.equal(quote('fc','dining',15.37,cfg,{},16).value,5.76);
  assert.equal(quote('amex','dining',15.37,cfg,{},16).earned,922.2);
  assert.equal(quote('ci','grocery',15.37,cfg,{},16).value,5.53);
  assert.equal(quote('debit','travel',1200,cfg).value,0);
  for (const amount of [-100,0,NaN,Infinity]) assert.equal(quote('vip','grocery',amount,cfg,{},105).earned,0);
  assert.throws(()=>quote('__proto__','dining',20,cfg));
});
