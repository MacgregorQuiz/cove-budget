'use strict';
// The bot keeps its random upload token. Only its SHA-256 fingerprint is
// configured on the server. Neither this token nor its digest grants reads.
const {createHmac,createHash,createCipheriv,createDecipheriv,randomBytes}=require('node:crypto');
const {equal}=require('./cloudplan.js');
if(!globalThis.Inbox)require('./inbox.js');
const digest=data=>createHash('sha256').update(data).digest('hex');
const sender=()=>process.env.COVE_BANK_SENDER_SHA256;
const authorized=token=>typeof token==='string'&&/^cove_[a-f0-9]{64}$/.test(token)&&equal(digest(token),sender());
const configured=()=>/^[a-f0-9]{64}$/.test(sender()||'');
const day=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Toronto'});
const prefix=key=>'bank/'+createHmac('sha256',key).update('Cove:bank:path:1').digest('hex')+'/';
const cipherKey=key=>createHmac('sha256',key).update('Cove:bank:storage:1').digest();
const invalid=code=>{throw Object.assign(Error('Report unavailable'),{code})};
const loadBlob=()=>import('@vercel/blob');
function validate(value){
 let report;
 try{report=Inbox.parse(value,day())}catch{invalid('INPUT')}
 for(const a of report.accounts){
  if(a.balance!==null||/\d/.test(a.name)||a.transactions.some(t=>!['purchase','refund'].includes(t.type)||t.status!=='posted'))invalid('INPUT');
 }
 return report;
}
async function deliver(token,value,key,load=loadBlob){
 if(!authorized(token)||!equal(key,key))invalid('DENIED');
 const report=value===null?null:validate(value);
 const blob=await load(),dir=prefix(key);
 const name=dir+(report?createHmac('sha256',key).update('Cove:report:1:'+JSON.stringify(report)).digest('hex'):'test')+'.json';
 const {blobs}=await blob.list({prefix:dir,limit:81});
 if(report&&blobs.some(b=>b.pathname===name))return;
 if(report&&blobs.length>=80)invalid('FULL');
 const iv=randomBytes(12),enc=createCipheriv('aes-256-gcm',cipherKey(key),iv);
 enc.setAAD(Buffer.from(name));
 const data=Buffer.concat([enc.update(JSON.stringify({sent:new Date().toISOString(),report})),enc.final()]);
 const value64=Buffer.concat([iv,enc.getAuthTag(),data]).toString('base64');
 try{
  await blob.put(name,value64,{access:'private',contentType:'text/plain',addRandomSuffix:false,
    allowOverwrite:!report,cacheControlMaxAge:60,ttlDays:30});
 }catch(e){
  if(!report||!(await blob.list({prefix:name,limit:1})).blobs.some(b=>b.pathname===name))throw e;
 }
}
async function feed(blob,key){
 const dir=prefix(key);
 const {blobs,hasMore}=await blob.list({prefix:dir,limit:81});
 if(hasMore||blobs.length>81)invalid('FULL');
 const results=[];
 let size=0;
 for(let i=0;i<blobs.length;i+=6){
  const batch=await Promise.all(blobs.slice(i,i+6).map(async b=>{
   if(!b.pathname.startsWith(dir)||!/^([a-f0-9]{64}|test)\.json$/.test(b.pathname.slice(dir.length)))invalid('STORAGE');
   const value=await blob.get(b.pathname,{access:'private',useCache:false});
   if(!value)return null;
   if(value.statusCode!==200||!value.stream)invalid('STORAGE');
   const buf=Buffer.from(await new Response(value.stream).text(),'base64');
   if((size+=buf.length)>2800000)invalid('FULL');
   const dec=createDecipheriv('aes-256-gcm',cipherKey(key),buf.subarray(0,12));
   dec.setAAD(Buffer.from(b.pathname));dec.setAuthTag(buf.subarray(12,28));
   const row=JSON.parse(Buffer.concat([dec.update(buf.subarray(28)),dec.final()]).toString());
   if(row.report&&Date.parse(day())-Date.parse(row.report.asOf)>31*86400000)return null;
   if(row.report)row.report=validate(row.report);
   return row;
  }));
  results.push(...batch.filter(Boolean));
 }
 results.sort((a,b)=>a.sent.localeCompare(b.sent));
 return {checked:results.at(-1)?.sent||'',tested:results.find(x=>!x.report)?.sent||'',
  connected:configured(),reports:results.filter(x=>x.report).map(x=>x.report)};
}
module.exports={authorized,deliver,feed,configured};
