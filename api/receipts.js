'use strict';
// Only the existing synced plan can collect the private batch.
const host='cove-budget.vercel.app';
const service='https://cove-daily-mtkboo.vercel.app/api/receipts';
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
module.exports=async function(req,res) {
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 const deny=code=>res.status(code).json({ok:false});
 const h=req.headers;
 if(req.method!=='POST')return deny(405);
 if(h.host!==host||h.origin!=='https://'+host||h['x-cove-receipts']!=='1'||req.url?.includes('?')||
    (h['sec-fetch-site']!==undefined&&h['sec-fetch-site']!=='same-origin'))return deny(403);
 if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(h['content-type']||''))return deny(415);
 if(Number(h['content-length'])>256)return deny(413);
 const key=process.env.COVE_INBOX_SERVICE;
 if(process.env.VERCEL_ENV!=='production'||!hex(key))return deny(503);
 try {
   const b=typeof req.body==='string'?JSON.parse(req.body):req.body;
   if(!hex(b?.secret)||Object.keys(b).length!==1)return deny(403);
   const r=await fetch(service,{method:'POST',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000),
     headers:{'Content-Type':'application/json','X-Cove-Service':key},body:JSON.stringify({secret:b.secret})});
   if(!r.ok)return deny(r.status===403?403:503);
   const data=await r.json();
   if(data?.ok!==true||!Array.isArray(data.orders)||!Number.isFinite(Date.parse(data.checked)))return deny(503);
   return res.status(200).json({ok:true,checked:data.checked,orders:data.orders});
 } catch {return deny(503)}
};
