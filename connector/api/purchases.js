'use strict';
// A write-only endpoint for senders that can POST JSON but cannot run MCP.
// Use the same upload-only bearer as MCP. Never put the key in a URL.
const mailbox = require('../mailbox.js');
const direct = require('../direct.js');
module.exports = async function purchases(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  const deny = status => res.status(status).json({ok:false});
  const h=req.headers;
  if(req.method!=='POST')return deny(405);
  if(process.env.VERCEL_ENV!=='production'||h.origin!==undefined||req.url?.includes('?'))return deny(403);
  const auth=/^Bearer (cove_[a-f0-9]{64})$/.exec(h.authorization||'');
  if(!auth)return deny(401);
  if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(h['content-type']||''))return deny(415);
  if(+h['content-length']>160000)return deny(413);
  try{
    const isDirect=direct.authorized(auth[1]);
    const box=isDirect?null:await mailbox.authorize(auth[1]);
    if(!box&&!isDirect)return deny(401);
    const value=typeof req.body==='string'?JSON.parse(req.body):req.body;
    if(!value||typeof value!=='object')return deny(400);
    if(Buffer.byteLength(JSON.stringify(value))>160000)return deny(413);
    const test=value.test===true&&Object.keys(value).length===1;
    if(isDirect)await direct.deliver(auth[1],test?null:value,process.env.COVE_INBOX_SERVICE);
    else await mailbox.deliver(box,test?null:value);
    return res.status(202).json({ok:true,queued:true,test});
  }catch(e){return deny(e instanceof SyntaxError||e.code==='INPUT'?400:e.code==='FULL'?429:503)}
};
