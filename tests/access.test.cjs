'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes,createHash}=require('node:crypto');
require('../vault.js');
require('../importer.js');
require('../drivers.js');
require('../inbox.js');
require('../bankfeed.js');
const direct=require('../connector/direct.js');
const {bridge}=require('../connector/access.js');
const {sync}=require('../connector/cloudplan.js');
const random=()=>randomBytes(32).toString('hex');
const hash=x=>createHash('sha256').update(x).digest('hex');
const key=random(),secret=random(),token='cove_'+random();
const today=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Toronto'});
const tx={description:'Starbucks',date:today,status:'posted',amount:3.05,type:'purchase'};
const report={asOf:today,currency:'CAD',accounts:[{name:'TD Chequing',balance:null,transactions:[tx]}]};
function rig(){
 const files=new Map();
 class BlobPreconditionFailedError extends Error{}
 const blob={
  BlobPreconditionFailedError,
  async put(name,data,o){
   assert.equal(o.access,'private');
   const old=files.get(name);
   if(old&&!o.allowOverwrite||o.ifMatch&&o.ifMatch!==old?.etag)throw new BlobPreconditionFailedError();
   const etag='"'+hash(data)+'"';
   files.set(name,{data,etag});
   return {etag};
  },
  async get(name,o){
   const v=files.get(name);
   if(!v)return null;
   assert.equal(o.useCache,false);
   return {statusCode:200,blob:{etag:v.etag},stream:new Response(v.data).body};
  },
  async list({prefix}){return {blobs:Array.from(files.keys()).filter(pathname=>pathname.startsWith(prefix)).map(pathname=>({pathname}))}}
 };
 const load=async()=>blob;
 const send=(input,auth=token)=>direct.deliver(auth,input,key,load);
 const call=(action,props={})=>bridge({action,...props},key,load);
 async function start(){
  const password=random();
  const envelope=await Vault.seal(await Vault.create(password),{_syncKey:secret,rows:[1,2,3]});
  await sync({action:'write',rev:'',secret,envelope},key,load);
  return {password,envelope};
 }
 return {call,start,send,files};
}
test('PIN enrolment requires the current plan and password, releases a non-exportable key, and locks after five misses',async()=>{
 const {call,start,files}=rig();
 assert.equal((await call('status')).exists,false);
 const {password,envelope}=await start();
 assert.equal((await call('status')).pin,false);
 const pin='042589';
 await assert.rejects(Vault.enrol(envelope,password,'045'));
 await assert.rejects(Vault.enrol(envelope,'incorrect',pin));
 const registration=await Vault.enrol(envelope,password,pin);
 assert.deepEqual(Object.keys(registration).sort(),['proof','salt','secret','wrapped']);
 await assert.rejects(call('enroll',{...registration,secret:random()}),{status:403});
 await call('enroll',registration);
 const data=JSON.stringify([...files.values()]);
 for(const piece of [registration.wrapped,registration.proof,password,secret])assert.ok(!data.includes(piece));
 const open=()=>Vault.withPin(envelope,pin,x=>call('unlock',x));
 const unlocked=await open();
 assert.equal(unlocked.handle.key.extractable,false);
 assert.deepEqual(unlocked.data.rows,[1,2,3]);
 const miss=()=>call('unlock',{salt:envelope.salt,proof:random()});
 const race=await Promise.allSettled([miss(),miss(),miss()]);
 assert.deepEqual(race.map(x=>x.reason.status).sort(),[401,409,409]);
 assert.equal((await open()).data._syncKey,secret);
 for(let n=1;n<=5;n++)await assert.rejects(miss(),{status:n===5?429:401});
 assert.equal((await call('status')).blocked,true);
 await assert.rejects(open(),{status:429});
 await call('enroll',registration);
 assert.equal((await open()).data._syncKey,secret);
});
test('only authenticated, posted purchases and refunds reach a private, deduplicated queue with a separate test',async t=>{
 const {send,call,start,files}=rig();
 process.env.COVE_BANK_SENDER_SHA256=hash(token);
 t.after(()=>delete process.env.COVE_BANK_SENDER_SHA256);
 await start();
 await assert.rejects(send(null,'cove_'+random()),{code:'DENIED'});
 await send(null);
 const health=await call('health');
 assert.equal(health.tested,true);
 assert.equal(health.reports,0);
 for(const fields of [{status:'pending'},{type:'transfer'},{type:'deposit'},{description:'long 123456789'}]){
  const invalid=structuredClone(report);
  Object.assign(invalid.accounts[0].transactions[0],fields);
  await assert.rejects(send(invalid),{code:'INPUT'});
 }
 for(const fields of [{balance:2},{name:'TD 1234'}]){
  const invalid=structuredClone(report);
  Object.assign(invalid.accounts[0],fields);
  await assert.rejects(send(invalid),{code:'INPUT'});
 }
 await send(report);await send(report);
 assert.equal(JSON.stringify([...files.values()]).includes(tx.description),false);
 await assert.rejects(call('reports',{secret:hash(token)}),{status:403});
 const batch=await call('reports',{secret});
 assert.deepEqual(batch.reports,[report]);
 assert.equal((await call('health')).reports,1);
});
test('overlapping reports match product names, keep refunds negative and never invent a missing bank',async()=>{
 const state={rules:[],transactions:[{account:'TD Staff Chequing',date:today,description:'Lunch',amount:14}],inbox:Inbox.blank()};
 const batch={ok:true,reports:[report,report],checked:new Date().toISOString()};
 const a=await BankFeed.integrate(state,batch,today);
 assert.equal(a.added,1);
 assert.equal(a.transactions.at(-1).account,'TD Staff Chequing');
 assert.equal(a.pref.td,today);assert.equal(a.pref.amex,'');
 assert.equal(state.transactions.length,1);
 Object.assign(state,{bankFeed:a.pref,inbox:a.inbox,transactions:a.transactions});
 assert.equal(await BankFeed.integrate(state,batch,today),null);
 const refund={...report,accounts:[{name:'Amex Cobalt',balance:null,transactions:[{...tx,type:'refund'}]}]};
 const b=await BankFeed.integrate(state,{...batch,reports:[report,refund],checked:new Date(Date.now()+1000).toISOString()},today);
 assert.equal(b.added,1);
 assert.equal(b.pref.amex,today);
 assert.equal(b.transactions.at(-1).amount,-tx.amount);
});

function route(name,extra){
 const fs=require('node:fs'),vm=require('node:vm');
 const sandbox={module:{},Buffer,AbortSignal,process:{env:{COVE_INBOX_SERVICE:key,VERCEL_ENV:'production'}},...extra};
 vm.runInNewContext(fs.readFileSync(require.resolve('../'+name),'utf8'),sandbox);
 return async function send(body,headers={},patch={}){
  const out={headers:{}};
  const res={setHeader(k,v){out.headers[k]=v},status(s){out.status=s;return this},json(v){out.data=JSON.parse(JSON.stringify(v))}};
  const req={body,method:'POST',url:'/api/test',headers:{'content-type':'application/json',...headers},...patch};
  await sandbox.module.exports(req,res);
  assert.equal(out.headers['Cache-Control'],'private, no-store');
  assert.ok(!JSON.stringify(out).includes(key)&&!JSON.stringify(out).includes(token));
  return out;
 };
}
test('the protected bridge checks the production host and same origin, and never echoes service metadata',async()=>{
 const headers={host:'cove-budget.vercel.app',origin:'https://cove-budget.vercel.app','x-cove-bridge':'1'};
 const input={action:'status'};
 let calls=0;
 const send=route('api/bridge.js',{fetch:async(url,req)=>{
  calls++;
  assert.equal(url,'https://cove-daily-mtkboo.vercel.app/api/bridge');
  assert.equal(req.redirect,'error');
  assert.equal(req.headers['X-Cove-Service'],key);
  return {ok:true,json:async()=>({ok:true,pin:true,exists:true,private:key})};
 }});
 for(const h of [{host:'wrong.invalid'},{origin:'https://wrong.invalid'},{'sec-fetch-site':'cross-site'},{'x-cove-bridge':'0'}]){
  assert.equal((await send(input,{...headers,...h})).status,403);
 }
 assert.equal((await send(input,headers,{url:'/api/bridge?x=1'})).status,403);
 assert.equal((await send({action:'other'},headers)).status,400);
 assert.equal(calls,0);
 assert.deepEqual((await send(input,headers)).data,{ok:true,exists:true,pin:true,blocked:false});
 assert.equal(calls,1);
});
test('the upload-only route requires a sender credential and rejects browser posts, URLs with queries and oversized bodies',async()=>{
 let delivered=0;
 const send=route('connector/api/purchases.js',{require:name=>name==='../mailbox.js'?
  {authorize:async()=>null}:{authorized:s=>s===token,deliver:async(s,value,k)=>{
   assert.equal(s,token);assert.equal(k,key);assert.equal(value,null);delivered++;
  }}});
 const auth={authorization:'Bearer '+token};
 const input={test:true};
 assert.equal((await send(input,{})).status,401);
 assert.equal((await send(input,auth,{method:'GET'})).status,405);
 assert.equal((await send(input,{...auth,origin:'https://wrong.invalid'})).status,403);
 assert.equal((await send(input,auth,{url:'/api/purchases?hello=1'})).status,403);
 assert.equal((await send(input,{...auth,'content-length':'200000'})).status,413);
 assert.equal(delivered,0);
 const result=await send(input,auth);
 assert.equal(result.status,202);
 assert.deepEqual(result.data,{ok:true,queued:true,test:true});
 assert.equal(delivered,1);
});
