'use strict';
// Private service behind the protected Cove site. Only the budget owner can
// enrol a PIN. A successful PIN check releases a client-wrapped vault key.
const {createHash,createHmac,createCipheriv,createDecipheriv,randomBytes}=require('node:crypto');
const {feed}=require('./direct.js');
const {equal,PlanError,storageTag}=require('./cloudplan.js');
const hash=value=>createHash('sha256').update(value).digest('hex');
const fail=code=>{throw new PlanError(code)};
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const b64=(s,n)=>typeof s==='string'&&Buffer.from(s,'base64').length===n&&Buffer.from(s,'base64').toString('base64')===s;
const exact=(b,fields)=>!!b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).length===fields.length&&fields.every(k=>Object.hasOwn(b,k));
const limit=5;
async function read(blob,path,checkTag=true){
 const value=await blob.get(path,{access:'private',useCache:false});
 if(value===null)return null;
 if(value.statusCode!==200||!value.stream||!value.blob?.etag)fail(503);
 return {data:await new Response(value.stream).json(),etag:checkTag?await storageTag(blob,path,value.blob.etag):value.blob.etag};
}
async function put(blob,path,data,old){
 const opts={access:'private',contentType:'application/json',addRandomSuffix:false,cacheControlMaxAge:60,
  ...(old?{allowOverwrite:true,ifMatch:old.etag}:{allowOverwrite:false})};
 try{
  const result=await blob.put(path,JSON.stringify(data),opts);
  if(!result?.etag)fail(503);
  return {data,etag:result.etag};
 }catch(e){
  if(blob.BlobPreconditionFailedError&&e instanceof blob.BlobPreconditionFailedError)fail(409);
  fail(503);
 }
}
function serverKey(key,salt,proof){
 return createHmac('sha256',key).update('cove:access:v1:'+salt+':'+proof).digest();
}
function protect(key,salt,proof,wrapped){
 const iv=randomBytes(12),enc=createCipheriv('aes-256-gcm',serverKey(key,salt,proof),iv);
 enc.setAAD(Buffer.from('cove:pin:1:'+salt));
 const ciphertext=Buffer.concat([enc.update(wrapped,'base64'),enc.final()]);
 return Buffer.concat([iv,enc.getAuthTag(),ciphertext]).toString('base64');
}
function release(key,salt,proof,value){
 const buf=Buffer.from(value,'base64');
 const dec=createDecipheriv('aes-256-gcm',serverKey(key,salt,proof),buf.subarray(0,12));
 dec.setAAD(Buffer.from('cove:pin:1:'+salt));
 dec.setAuthTag(buf.subarray(12,28));
 return Buffer.concat([dec.update(buf.subarray(28)),dec.final()]).toString('base64');
}
async function bridge(input,key,load=()=>import('@vercel/blob')){
 if(!hex(key))fail(403);
 if(!['status','enroll','unlock','reports','health'].includes(input?.action))fail(400);
 const blob=await load(),root=hash('cove:plan:v1:'+key);
 const plan=(await read(blob,'plans/'+root+'.json',false))?.data;
 if(!plan)return input.action==='status'||input.action==='health'?{ok:true,exists:false}:fail(404);
 const salt=plan.envelope?.salt;
 if(!b64(salt,16)||!hex(plan.secretHash)||!plan.envelope?.ciphertext)fail(503);
 if(input.action==='reports'||input.action==='enroll'){
  if(!hex(input.secret)||!equal(hash(input.secret),plan.secretHash))fail(403);
 }
 if(input.action==='reports'){
  if(!exact(input,['action','secret']))fail(400);
  const f=await feed(blob,key);
  return {ok:true,...f};
 }
 const path='access/'+hash('cove:device-pin:v1:'+root+':'+salt)+'.json';
 const record=await read(blob,path);
 if(record&&(!Number.isInteger(record.data.tries)||record.data.tries<0||record.data.tries>limit||!b64(record.data.sealed,88)))fail(503);
 if(input.action==='health'){
  let f,feedReady=false;
  try{f=await feed(blob,key);feedReady=true}catch{}
  return {ok:true,exists:true,pin:!!record,feedReady,connected:!!f?.connected,tested:!!f?.tested,reports:f?.reports?.length||0};
 }
 if(input.action==='status')return {ok:true,exists:true,pin:!!record,blocked:record?.data.tries>=limit};
 if(!hex(input.proof)||input.salt!==salt)fail(400);
 if(input.action==='enroll'){
  if(!exact(input,['action','salt','proof','secret','wrapped'])||!b64(input.wrapped,60))fail(400);
  await put(blob,path,{sealed:protect(key,salt,input.proof,input.wrapped),tries:0},record);
  return {ok:true};
 }
 if(!exact(input,['action','salt','proof'])||!record)fail(400);
 if(record.data.tries>=limit)fail(429);
 // Reserve an attempt with the blob's current ETag before processing it.
 // Parallel requests cannot all use the same remaining attempt.
 const reserved=await put(blob,path,{sealed:record.data.sealed,tries:record.data.tries+1},record);
 let wrapped;
 try{wrapped=release(key,salt,input.proof,record.data.sealed)}catch{fail(reserved.data.tries===limit?429:401)}
 await put(blob,path,{sealed:record.data.sealed,tries:0},reserved);
 return {ok:true,wrapped};
}
module.exports={bridge};
