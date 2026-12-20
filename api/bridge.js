'use strict';
// The entire production domain, including this route, requires Vercel Authentication.
const host='cove-budget.vercel.app';
const upstream='https://cove-daily-mtkboo.vercel.app/api/';
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 const deny=code=>res.status(code).json({ok:false});
 const h=req.headers,key=process.env.COVE_INBOX_SERVICE;
 if(process.env.VERCEL_ENV!=='production'||!hex(key))return deny(503);
 if(h.host!==host)return deny(403);
 const health=req.method==='GET';
 if(!health){
  if(req.method!=='POST')return deny(405);
  if(h.origin!=='https://'+host||h['x-cove-bridge']!=='1'||req.url?.includes('?')||
    (h['sec-fetch-site']!==undefined&&h['sec-fetch-site']!=='same-origin'))return deny(403);
  if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(h['content-type']||''))return deny(415);
  if(+h['content-length']>1536||JSON.stringify(req.body||'').length>1536)return deny(413);
 }
 async function call(path,body){
  const r=await fetch(upstream+path,{method:'POST',headers:{'Content-Type':'application/json','X-Cove-Service':key},
   cache:'no-store',redirect:'error',signal:AbortSignal.timeout(22000),body:JSON.stringify(body)});
  if(!r.ok)throw Object.assign(Error('Unavailable'),{status:r.status});
  const data=await r.json();if(data?.ok!==true)throw Error('Unavailable');
  return data;
 }
 try{
  if(health){
   // Read-only operational check, never returns a plan, key, user or transaction.
   const safe=async(path,body)=>call(path,body).catch(e=>({failure:e.status||503}));
   const [status,plan]=await Promise.all([safe('bridge',{action:'health'}),safe('plan',{action:'read'})]);
   const exists=!!plan.rev&&!!plan.envelope?.ciphertext;
   const unchanged=exists&&await safe('plan',{action:'read',rev:plan.rev});
   const ok=!status.failure&&!plan.failure&&!unchanged?.failure;
   return res.status(ok?200:503).json({ok,planReady:exists&&status.exists===true,readCheck:!!unchanged?.unchanged,
    statusCode:status.failure||200,planCode:plan.failure||200,refreshCode:unchanged?.failure||(exists?200:null),
    pin:status.pin===true,feedReady:status.feedReady===true,connected:status.connected===true,
    tested:status.tested===true,reports:Number(status.reports)||0});
  }
  const input=typeof req.body==='string'?JSON.parse(req.body):req.body;
  if(!['status','enroll','unlock','reports'].includes(input?.action))return deny(400);
  const out=await call('bridge',input);
  if(input.action==='status')return res.status(200).json({ok:true,exists:!!out.exists,pin:!!out.pin,blocked:!!out.blocked});
  if(input.action==='unlock'&&/^[A-Za-z0-9+/]{80}$/.test(out.wrapped))return res.status(200).json({ok:true,wrapped:out.wrapped});
  if(input.action==='enroll')return res.status(200).json({ok:true});
  if(input.action==='reports'&&Array.isArray(out.reports)&&typeof out.checked==='string')return res.status(200).json({
   ok:true,reports:out.reports,checked:out.checked,connected:out.connected===true,tested:!!out.tested});
  return deny(503);
 }catch(e){return deny(e instanceof SyntaxError?400:[400,401,403,404,409,429].includes(e.status)?e.status:503)}
};
