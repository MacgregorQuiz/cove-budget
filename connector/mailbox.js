'use strict';
const {randomBytes,createHash,timingSafeEqual,createPublicKey,publicEncrypt,createCipheriv,constants}=require('node:crypto');
require('./inbox.js');
const store=()=>import('@vercel/blob');
const hash=x=>createHash('sha256').update(x).digest('hex');
const hex=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const eq=(a,b)=>hex(a)&&hex(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const error=code=>{throw Object.assign(Error('Inbox request failed'),{code})};
const encode=b=>b.toString('base64');
const pathOf=id=>'pairs/'+id+'.json';
const prefix=id=>'sealed/'+id+'/';
const opts={access:'private',contentType:'application/json',addRandomSuffix:false,allowOverwrite:false,cacheControlMaxAge:60};
async function read(path){
 const result=await (await store()).get(path,{access:'private',useCache:false});
 if(!result)return null;
 if(result.statusCode!==200)error('STORAGE');
 return new Response(result.stream).json();
}
async function authorize(token){
 if(typeof token!=='string'||!/^cove_[0-9a-f]{64}$/.test(token))return null;
 const id=hash(token);
 const pair=await read(pathOf(id));
 if(!pair)return null;
 return {id,publicKey:pair.publicKey};
}
function pub(der){
 if(typeof der!=='string'||!/^[a-zA-Z0-9+/=]{330,760}$/.test(der))error('INPUT');
 let k;
 try{k=createPublicKey({key:Buffer.from(der,'base64'),format:'der',type:'spki'})}catch{error('INPUT')}
 if(k.asymmetricKeyType!=='rsa'||k.asymmetricKeyDetails.modulusLength!==3072||k.asymmetricKeyDetails.publicExponent!==65537n)error('INPUT');
 return k;
}
function seal(box,id,payload){
 const key=randomBytes(32),iv=randomBytes(12);
 const cipher=createCipheriv('aes-256-gcm',key,iv);
 cipher.setAAD(Buffer.from('cove:daily:1:'+box.id+':'+id));
 const data=Buffer.concat([cipher.update(JSON.stringify(payload),'utf8'),cipher.final(),cipher.getAuthTag()]);
 const wrapped=publicEncrypt({key:pub(box.publicKey),oaepHash:'sha256',padding:constants.RSA_PKCS1_OAEP_PADDING},key);
 return {id,iv:encode(iv),key:encode(wrapped),data:encode(data)};
}
async function deliver(box,input){
 const now=new Date();
 let summary=null;
 if(input!==null){
  try{summary=Inbox.parse(input,now.toLocaleDateString('sv-SE',{timeZone:'America/Toronto'}))}catch{error('INPUT')}
 }
 const {put,list}=await store();
 const path=prefix(box.id);
 const {blobs}=await list({prefix:path,limit:50});
 if(blobs.length>=50)error('FULL');
 const id=Date.now().toString()+'-'+randomBytes(12).toString('hex');
 const packet=seal(box,id,{sent:now.toISOString(),summary});
 await put(path+id+'.json',JSON.stringify(packet),{...opts,ttlDays:14});
}
async function service(input){
 if(!input||!hex(input.box)||!hex(input.read))error('INPUT');
 const {action,box,read:secret}=input;
 const {put,del,list}=await store();
 const path=pathOf(box),dir=prefix(box);
 if(action==='register'){
  const key=pub(input.publicKey);
  await put(path,JSON.stringify({read:hash(secret),publicKey:encode(key.export({format:'der',type:'spki'}))}),opts);
  return {ok:true};
 }
 const pair=await read(path);
 if(!pair&&action==='revoke')return {ok:true};
 if(!pair||!eq(pair.read,hash(secret)))error('INVALID');
 if(action==='pull'){
  const {blobs,hasMore}=await list({prefix:dir,limit:5});
  const packets=await Promise.all(blobs.map(b=>read(b.pathname)));
  return {ok:true,more:!!hasMore,packets:packets.filter(Boolean)};
 }
 if(action==='ack'){
  if(!Array.isArray(input.ids)||input.ids.length>5||!input.ids.length||
    !input.ids.every(k=>typeof k==='string'&&/^\d{13}-[a-f0-9]{24}$/.test(k)))error('INPUT');
  await del(input.ids.map(id=>dir+id+'.json'));
  return {ok:true};
 }
 if(action==='revoke'){
  await del(path);
  const {blobs}=await list({prefix:dir,limit:100});
  if(blobs.length)await del(blobs.map(x=>x.pathname));
  return {ok:true};
 }
 error('INPUT');
}
module.exports={service,authorize,deliver,eq};
