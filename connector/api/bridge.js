'use strict';
const {equal,PlanError}=require('../cloudplan.js');
const {bridge}=require('../access.js');
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 const deny=code=>res.status(code).json({ok:false});
 const key=process.env.COVE_INBOX_SERVICE,h=req.headers;
 if(process.env.VERCEL_ENV!=='production'||!equal(key,h['x-cove-service'])||h.origin!==undefined)return deny(403);
 if(req.method!=='POST'||req.url?.includes('?')||!/^application\/json\b/i.test(h['content-type']||''))return deny(400);
 if(+h['content-length']>1536||JSON.stringify(req.body||'').length>1536)return deny(413);
 try{return res.status(200).json(await bridge(typeof req.body==='string'?JSON.parse(req.body):req.body,key))}
 catch(e){return deny(e instanceof PlanError?e.status:503)}
};
