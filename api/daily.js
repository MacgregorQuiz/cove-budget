'use strict';
// Called from an unlocked, protected production tab. The upstream location is fixed.
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 const deny=status=>res.status(status).json({ok:false});
 if(req.method!=='POST')return deny(405);
 if(req.headers.origin!=='https://cove-budget.vercel.app'||req.headers['x-cove-inbox']!=='1'||
    req.headers.host!=='cove-budget.vercel.app'||req.url?.includes('?'))return deny(403);
 if(!/^application\/json\b/i.test(req.headers['content-type']||'')||
    !['register','pull','ack','revoke'].includes(req.body?.action)||JSON.stringify(req.body).length>4096)return deny(400);
 const key=process.env.COVE_INBOX_SERVICE;
 if(!key||process.env.VERCEL_ENV!=='production')return deny(503);
 try{
  const {action,box,read,ids,publicKey}=req.body;
  const r=await fetch('https://cove-daily-mtkboo.vercel.app/api/manage',{
    method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(23000),
    headers:{'Content-Type':'application/json','X-Cove-Service':key},
    body:JSON.stringify({action,box,read,ids,publicKey})
  });
  if(!r.ok)return deny([400,410].includes(r.status)?r.status:503);
  const data=await r.json();
  if(!data.ok)return deny(503);
  return res.status(200).json(action==='pull'?{ok:true,packets:data.packets,more:data.more}:{ok:true});
 }catch{return deny(503)}
};
