'use strict';
const {service,eq}=require('../mailbox.js');
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store');
 const key=process.env.COVE_INBOX_SERVICE;
 if(!eq(key,req.headers['x-cove-service'])||req.headers.origin)return res.status(403).json({ok:false});
 if(req.method!=='POST'||!/^application\/json\b/i.test(req.headers['content-type']||'')||
    req.url?.includes('?')||JSON.stringify(req.body||'').length>4096)return res.status(400).json({ok:false});
 try{return res.status(200).json(await service(req.body))}
 catch(err){return res.status(err.code==='INPUT'?400:err.code==='INVALID'?410:503).json({ok:false})}
};
