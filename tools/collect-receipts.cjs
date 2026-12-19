// Run from the scheduled task's tool environment. No inbox credentials or order data live here.
// Arguments identify the owner's Vercel resources. All writes target the single encrypted batch.
async function collect(tools, teamId, projectId, edgeConfigId, pause) {
  function parse(messages,cancelled=[]) {
  const orders=[], seen=new Set(), skipped=[];
  const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit'});
  const cents=s=>Math.round(Number(s.replaceAll(',',''))*100);
  for (const {id,ts,body} of messages) {
    if (!/^[a-f0-9]{12,24}$/.test(id) || typeof body!=='string' || !Number.isFinite(Date.parse(ts))) { skipped.push(id);continue; }
    const pieces=body.replace(/https?:\S+/g,'').replace(/[\u034f\u200b-\u200f]/g,'').replace(/\s+/g,' ').split(/Order\s*#\s*(\d{3}-\d{7}-\d{7})/i);
    if (pieces.length<3) {skipped.push(id);continue;}
    for(let i=1;i<pieces.length;i+=2){
      if(seen.has(pieces[i])||cancelled.includes(pieces[i])) continue;
      const chunk=pieces[i+1].split(/\bTotal\s*:?\s*\$?\s*([\d,]+(?:\.\d{1,2})?)\s*CAD\b/i);
      const items=[...chunk[0].matchAll(/\*\s+(.{1,800}?)\s+Quantity\s*:\s*(\d+)\s+\$?\s*([\d,]+(?:\.\d{1,2})?)\s*CAD\b/gi)].map(m=>[m[1].trim(),Number(m[2]),cents(m[3])]);
      const total=chunk[1]&&cents(chunk[1]);
      if(!items.length || items.length>80 || items.length!==(chunk[0].match(/Quantity\s*:/gi)||[]).length || !(total>0 && total<=100000000) ||
        items.some(([n,q,u])=>!n || q<1 || q>1000 || !(u>=0&&u<=100000000)||/@|https?:|Order\s*#|View or edit order/i.test(n))) {skipped.push(id);continue;}
      seen.add(pieces[i]);orders.push([date.format(new Date(ts)),id,total,items]);
    }
  }
  return {orders,skipped};
}
  function archive(name,content){
 const utf=s=>Array.from(unescape(encodeURIComponent(s)),c=>c.charCodeAt(0));
 const h=Array(512).fill(0),put=(i,s)=>h.splice(i,s.length,...utf(s)),oct=(n,w)=>n.toString(8).padStart(w,'0');
 const b=utf(content);put(0,name);put(100,'0000600');put(108,'0000000');put(116,'0000000');put(124,oct(b.length,11));put(136,'00000000000');put(148,'        ');put(156,'0');put(257,'ustar');put(263,'00');put(148,oct(h.reduce((x,y)=>x+y),6)+'\0 ');
 const t=h.concat(b,Array((512-(b.length%512))%512+1024).fill(0));
 const zip=[31,139,8,0,0,0,0,0,0,3];
 for(let i=0;i<t.length;i+=32000){let v=t.slice(i,i+32000),n=v.length;zip.push(+(i+n===t.length),n&255,n>>8,255-(n&255),255-(n>>8),...v)}
 let crc=-1;for(const a of t){crc^=a;for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}
 for(let n of [~crc,t.length])for(let k=0;k<4;k++)zip.push((n>>>(8*k))&255);
 const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";let out='';
 for(let i=0;i<zip.length;i+=3){let n=(zip[i]<<16)|(zip[i+1]<<8)|(zip[i+2]|0);out+=alphabet[n>>18]+alphabet[n>>12&63]+(i+1<zip.length?alphabet[n>>6&63]:'=')+(i+2<zip.length?alphabet[n&63]:'=')}
 return out;
}
  const seal="'use strict';\nconst crypto=require('node:crypto'),fs=require('node:fs'),zlib=require('node:zlib');\nconst key=Buffer.from('MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAt3DYqA59UUlNR1MLKNfQWg08+FiO4NFgLi2XVOCbS79W09K/vL5FB5gGryKLD8H9c627bhzLlu7P2YEkh/pbWaL3rX6n9WG8BDEmvzdp6sg/8w77QzMoJY6o3SSCe6PWH+HtO2Q+t9KGUemfZDO60KXF33yMziKmIDu63SOmOApE6b5xSOkD/FgGzTXmJ2pLmuLjoZwkP+7ZNgVHQGeqCl8kvHDzGdjN1ppUKRf96eJo9SQtCff8uunqFNQSzu5fAKpmUzofxW/dqEWWj0ZGwUzG+f/2zLMaH4EUIQww3uvu9F3I5QVLx/kwXM2sOU9m18jzERmfKgG99FitWMpcBzU2uUq8glsSRYL96OwqySgTZwIqeEpxHBNdOusetIe6PKvgTKqJEew6wQXzV5OYS9x8CWCmEO654vm2WiYAvisYHYmoCSHtsqH6WRNh4Whf01tIsKvhBFG5SfRVhwnsgk9O6oyGqRkDkZI/o9n8oWTI3mQFw9tbfKaTcYdzK7WNAgMBAAE=','base64');\nconst orders=JSON.parse(fs.readFileSync('batch.json','utf8'));\nif(!Array.isArray(orders)||orders.length>2000||JSON.stringify(orders).length>440000)throw Error('Check volume');\nconst clear=Buffer.from(JSON.stringify({v:1,checked:new Date().toISOString(),orders}));\nconst aes=crypto.randomBytes(32),iv=crypto.randomBytes(12),enc=crypto.createCipheriv('aes-256-gcm',aes,iv);\nenc.setAAD(Buffer.from('cove:receipts:1'));\nconst payload=Buffer.concat([enc.update(zlib.gzipSync(clear)),enc.final()]);\nconst wrapped=crypto.publicEncrypt({key,type:'spki',format:'der',oaepHash:'sha256'},aes);\nconst result=Buffer.concat([wrapped,iv,enc.getAuthTag(),payload]).toString('base64');\nfs.writeFileSync('feed.txt',result);\nconsole.log(JSON.stringify({size:result.length,digest:crypto.createHash('sha256').update(result).digest('hex')}));";
  const ensure=(ok,msg)=>{if(!ok) throw Error(msg)};
  async function search(query) {
    const out=[];let next_page_token;
    do {
      const r=await tools.mcp__codex_apps__gmail_search_emails({query,max_results:60,next_page_token});
      const page=r.structuredContent;
      ensure(Array.isArray(page?.emails),'Gmail search failed');
      out.push(...page.emails);next_page_token=page.next_page_token;
      ensure(out.length<=500,'Check inbox volume');
    }while(next_page_token);
    return out;
  }
  const since='after:2026/11/18 newer_than:90d';
  const emails=await search('from:auto-confirm@amazon.ca subject:ordered '+since);
  const cancels=await search('from:amazon.ca {subject:cancelled subject:canceled} '+since);
  const cancelled=cancels.filter(e=>/@amazon\.ca>?$/i.test(e.from_)&&/has been cancel(l)?ed/i.test(e.subject)).flatMap(e=>e.subject.match(/\d{3}-\d{7}-\d{7}/g)||[]);
  const messages=[];
  for(let i=0;i<emails.length;i+=12){
    const slice=emails.slice(i,i+12);
    const r=await tools.mcp__codex_apps__gmail_batch_read_email({message_ids:slice.map(m=>m.id)});
    const records=r.structuredContent?.responses;
    ensure(records?.length===slice.length,'Incomplete Gmail response');
    for(const m of slice){
      const payload=records.find(r=>r.id===m.id)?.payload;
      ensure(payload&&/(^|[<\s])auto-confirm@amazon\.ca>?$/i.test(m.from_),'Check message sender');
      const part=payload.parts?.find(p=>p.mime_type==='text/plain')||(payload.mime_type==='text/plain'?payload:null);
      messages.push({ts:m.email_ts,id:m.id,body:part?.body?.content});
    }
  }
  const {orders,skipped}=parse(messages,cancelled);
  ensure(!skipped.length,'Could not parse '+skipped.length+' order sections. Retained prior delivery.');
  async function call(t,params) {
    const r=await t({teamId,...params});
    ensure(!r.isError,'Vercel operation failed');
    const d=r.structuredContent||JSON.parse(r.content[0].text);
    return d?.result||d;
  }
  const started=await call(tools.mcp__codex_apps__vercel_create_sandboxes_v4,{requestBody:{projectId,timeout:120000,persistent:false}});
  const sessionId=started.sandbox?.currentSessionId;
  ensure(sessionId,'No temporary encryption environment');
  try{
    async function run(code){
      const res=await call(tools.mcp__codex_apps__vercel_run_session_command,{sessionId,requestBody:{command:'node',args:['-e',code],wait:true,logs:true}});
      ensure(res.items.at(-1)?.command?.exitCode===0,'Receipt processing failed');
      return res.items.filter(x=>x.stream==='stdout').map(x=>x.data).join('').trim();
    }
    const status=async()=>JSON.parse(await run("fetch('https://cove-daily-mtkboo.vercel.app/api/receipts',{redirect:'error'}).then(async r=>console.log(JSON.stringify(await r.json())))"));
    const prior=await status();
    ensure(prior.ok && prior.publicKey?.length===564 && seal.includes(prior.publicKey),'Check receipt service public key');
    const result=await tools.mcp__codex_apps__vercel_write_session_files({teamId,sessionId,requestBody:archive('batch.json',JSON.stringify(orders))});
    ensure(!result.isError,'Temporary file failed');
    const proof=JSON.parse(await run(seal));
    let value='';
    for(let i=0;i<proof.size;i+=1400)value+=await run("console.log(require('node:fs').readFileSync('feed.txt','utf8').slice("+i+","+(i+1400)+"))");
    ensure(value.length===proof.size&&/^[a-zA-Z0-9+/=]+$/.test(value)&&proof.size<850000,'Envelope check failed');
    const saved=await call(tools.mcp__codex_apps__vercel_patch_global_config_items,{edgeConfigId,requestBody:{items:[{operation:'upsert',key:'feed',value}]}});
    ensure(saved.status==='ok','Receipt delivery failed');
    for(let i=0;i<5;i++){
      if(i)await pause(3200);
      const result=await status();
      if(result.ok&&result.digest===proof.digest){
        ensure(result.ready,'No linked plan detected');
        return {confirmed:true,emails:emails.length,orders:orders.length,excluded:messages.reduce((n,m)=>n+[...m.body.matchAll(/Order\s*#\s*(\d{3}-\d{7}-\d{7})/gi)].filter(x=>cancelled.includes(x[1])).length,0)};
      }
    }
    throw Error('Delivery could not be verified');
  } finally {
    await tools.mcp__codex_apps__vercel_stop_session({teamId,sessionId});
  }
}
