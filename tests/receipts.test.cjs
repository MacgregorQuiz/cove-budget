'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
require('../drivers.js');
require('../receipts.js');
const order=['2026-01-01','aaaaaaaaaaaaaaaa',1234,[['Example',1,1234]]];
const charge={date:'2026-01-04',amount:12.34,description:'AMZN Mktp CA',category:'Shopping'};
test('only unique purchases within three calendar days in the full plan',()=>{
  const matched=Receipts.link([charge],[order]);
  assert.equal(matched.get(charge),order);
  assert.equal(Receipts.link([charge,{...charge}],[order]).size,0);
  assert.equal(Receipts.link([charge],[order,structuredClone(order)]).size,0);
  for(const override of [{amount:-12.34},{amount:12.35},{description:'Amazon Prime'},{description:'Elsewhere'},{date:'2026-01-05'},{category:'Transfers'}]){
    assert.equal(Receipts.link([{...charge,...override}],[order]).size,0);
  }
});
test('parse as data and reject malformed email links or prices',()=>{
  assert.deepEqual(Receipts.validate(),[]);
  assert.deepEqual(Receipts.read(JSON.stringify({coveReceipts:1,orders:[order]})),[order]);
  assert.throws(()=>Receipts.read('<script>throw 1;</script>'),/receipt format/);
  for(const [index,value] of [[1,'https://example.org'],[0,'2026-02-30'],[2,123.5],[3,[['bad',0,90]]]]) {
    const invalid=structuredClone(order);invalid[index]=value;
    assert.throws(()=>Receipts.validate([invalid]));
  }
});
test('multi-order confirmations are idempotent without conflating different orders',()=>{
  const other=structuredClone(order);other[2]=2500;
  const batch=Receipts.read('const tx=[],orders='+JSON.stringify([order,other])+';\nconst titles=[];');
  assert.deepEqual(Receipts.merge(batch,batch),[order,other]);
  assert.equal(Receipts.merge([], [order,order]).length,2);
});
test('paste stores no address or order number and separates email sections',()=>{
  const section='Order # 123-1234567-1234567\nView or edit order\n* Example\nQuantity: 2\n 6.17 CAD\nTotal\n12.34 CAD\n';
  const parsed=Receipts.paste('Delivery address\n'+section+section,'2026-01-01');
  assert.deepEqual(parsed,[0,1].map(()=>['2026-01-01','',1234,[['Example',2,617]]]));
  assert.throws(()=>Receipts.paste(section.replaceAll('CAD','USD'),'2026-01-01'));
});
