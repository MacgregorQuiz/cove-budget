(() => {
 'use strict';
 const endpoint='https://cove-daily-mtkboo.vercel.app/api/mcp';
 const blank=()=>({pair:null,tested:'',report:'',last:''});
 const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
 function validate(v){
  if(v===undefined)return blank();
  const bad=()=>{throw Error('Check the saved daily connection.')};
  if(!v||!['last','report','tested'].every(k=>typeof v[k]==='string'&&v[k].length<=300)||
    v.report&&(!/^20\d\d-\d\d-\d\d$/.test(v.report)||!Number.isFinite(Date.parse(v.report))))bad();
  const p=v.pair;
  if(p===null)return blank();
  if(!p||![p.write,p.box,p.read].every(hex)||typeof p.privateKey!=='string'||!/^[a-zA-Z0-9+/=]{1800,3000}$/.test(p.privateKey)||
    !/^\d{4}-\d\d-\d\d$/.test(p.since)||!Number.isFinite(Date.parse(p.since)))bad();
  const {box,read,write,privateKey,since}=p;
  return {pair:{box,read,write,privateKey,since},tested:v.tested,report:v.report,last:v.last};
 }
 const text=new TextEncoder();
 const algorithm={name:'RSA-OAEP',hash:'SHA-256'};
 const toHex=bytes=>Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
 const secret=()=>toHex(crypto.getRandomValues(new Uint8Array(32)));
 const pack=data=>btoa(String.fromCharCode(...new Uint8Array(data)));
 const unpack=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
 async function generate(since){
  const keys=await crypto.subtle.generateKey({...algorithm,modulusLength:3072,publicExponent:Uint8Array.of(1,0,1)},true,['encrypt','decrypt']);
  const write=secret(),read=secret();
  const box=toHex(await crypto.subtle.digest('SHA-256',text.encode('cove_'+write)));
  const privateKey=pack(await crypto.subtle.exportKey('pkcs8',keys.privateKey));
  const publicKey=pack(await crypto.subtle.exportKey('spki',keys.publicKey));
  return {pair:{write,read,box,since,privateKey},publicKey};
 }
 async function openPacket(p,packet){
  if(!packet||!/^\d{13}-[a-f0-9]{24}$/.test(packet.id)||packet.key?.length!==512||
     packet.iv?.length!==16||typeof packet.data!=='string'||packet.data.length>280000)throw Error('Invalid packet.');
  const key=await crypto.subtle.importKey('pkcs8',unpack(p.privateKey),algorithm,false,['decrypt']);
  const raw=await crypto.subtle.decrypt({name:'RSA-OAEP'},key,unpack(packet.key));
  const aes=await crypto.subtle.importKey('raw',raw,{name:'AES-GCM'},false,['decrypt']);
  const json=await crypto.subtle.decrypt({name:'AES-GCM',iv:unpack(packet.iv),additionalData:text.encode('cove:daily:1:'+p.box+':'+packet.id)},aes,unpack(packet.data));
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(json));
 }
 async function request(pair,action,extra={}){
  const r=await fetch('/api/daily',{method:'POST',headers:{'Content-Type':'application/json','X-Cove-Inbox':'1'},
   body:JSON.stringify({box:pair.box,read:pair.read,action,...extra}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000)});
  if(r.status===410)throw Object.assign(Error('Disconnected'),{gone:true});
  if(!r.ok)throw Error('Unavailable');
  const result=await r.json();
  if(!result.ok)throw Error('Unavailable');
  return result;
 }
 const instructions=`Use the Cove connector for my existing nightly 9 PM Toronto routine. Call test_connection once now without bank data. After it succeeds, use submit_daily_summary every night to send just that day's TD and American Express balances and new CAD activity. Use the read-only views you already have. No backfill. Include new postings since the prior run, even if previously pending. Use the posting date. Use stable, unique product nicknames such as TD Chequing or Amex Cobalt. No account numbers, personal details, logins, codes or statement files. Use positive amounts with the correct type. A payment is a credit to the card and an outgoing card payment is a transfer. Use positive balances for card debt or cash on deposit. Include an account with no charges if its balance is available. Flag suspected duplicates or unusual charges on the original row, never repeat a flagged row. Never guess missing values or currencies. Tell me if an account or delivery fails. Do not change my accounts or make transfers.`;
 const setupMessage=`Use my existing 9 PM Toronto routine for direct delivery to Cove. Add or reuse the Cove Remote HTTPS MCP connector at ${endpoint}. Request the complete Authorization header value (Bearer included) via a secure secret card, never chat. If you cannot set it securely, stop and show me the connector settings. Call test_connection without account data. Only after success, add submit_daily_summary to that same routine. Use my existing read-only TD and Amex sessions, no email search. Each night send CAD balances and new activity since the previous run, including newly posted items. Use posting dates and stable product nicknames. Report positive amounts and set the transaction type. Flag duplicates and unusual charges on the original row. No backfill, account numbers, credentials or personal details. Never change accounts or move money. Keep email delivery unchanged. Tell me if setup or a delivery fails.`;
 // Only a public endpoint and a static task description go in this link.
 const grokLink='grokbot://app/v1/prompt?text='+encodeURIComponent(setupMessage);
 const session=()=>({busy:false,names:[],checked:'',error:'',attempt:0});
 let ui=session();
 function repaint(){
  if(demo||dialog.open)return;
  if(page==='Inbox')render();
  else if(page==='Overview'){
   const tag=document.querySelector('#dailyStatus');
   if(tag)tag.innerHTML=status();
  }
 }
 function status(){
  const d=state.daily;
  const held=state.inbox.held.length;
  const name=ui.error?'Check sync':ui.names.length?'Match accounts':held?`${held} to review`:
   ui.busy?'Checking…':!d.pair?'Connect Grok':d.report?'Daily inbox · '+dateLabel(d.report):d.tested?'Test received':'Awaiting Grok';
  return btn('nav',esc(name),'refresh','link','Inbox');
 }
 const activePlan=(s,h)=>state===s&&handle===h&&h&&!demo;
 async function connect(){
  if(!handle||ui.busy||state.daily.pair||failedSave)return;
  const s=state,h=handle,u=ui;u.busy=true;u.error='';repaint();
  try{
   const {pair,publicKey}=await generate(torontoToday());
   if(!activePlan(s,h))return;
   await request(pair,'register',{publicKey});
   if(!activePlan(s,h)){await request(pair,'revoke');return}
   state.daily={...blank(),pair};
   persist('Connector ready');
   await queued;
   if(failedSave){
    await request(pair,'revoke');
    if(activePlan(s,h))state.daily=blank();
    throw Error();
   }
  }catch{u.error='Could not set up the connector. Check your internet connection and unlock the saved plan on cove-budget.vercel.app.'}
  finally{u.busy=false;if(ui===u)repaint()}
 }
 // The app serializes Vault writes and checks for concurrent tabs. Acknowledge
 // the delivery only after its encrypted copy has reached the active plan.
 function persist(message){
  save(message,true);
 }
 async function sync(manual=false){
  const s=state,h=handle,p=s.daily.pair,u=ui;
  if(!activePlan(s,h)||!p||u.busy||failedSave||dialog.open)return;
  u.busy=true;u.attempt=Date.now();u.error='';u.names=[];repaint();
  let changed=false;
  try{
   for(let i=0;i<10;i++){
    const {packets,more}=await request(p,'pull');
    if(!activePlan(s,h)||p!==s.daily.pair||dialog.open||failedSave)return;
    if(!Array.isArray(packets)||packets.length>5)throw Error();
    if(!packets.length)break;
    const ids=[];
    const before=JSON.stringify([s.inbox,s.transactions,s.excluded,s.rules]);
    const next={transactions:s.transactions.slice(),inbox:structuredClone(s.inbox),excluded:s.excluded,rules:s.rules,note:s.note};
    const info={...s.daily};
    for(const packet of packets){
     const {summary,sent}=await openPacket(p,packet);
     if(summary===null)info.tested=sent;
     else{
      const report=Inbox.parse(summary,torontoToday());
      if(report.asOf>=p.since){
       const missing=Inbox.unmapped(next,report);
       if(missing.length){u.names=missing;break}
       let older=0;
       for(const a of report.accounts){
        const n=a.transactions.length;
        a.transactions=a.transactions.filter(t=>t.date>=p.since);
        older+=n-a.transactions.length;
       }
       const r=await Inbox.merge(next,report,torontoToday());
       info.report=report.asOf;
       info.last=`Last delivery · ${r.added} added · ${r.held} sent to review · ${r.skipped+older} skipped · ${r.pending} pending`;
      }
     }
     ids.push(packet.id);
    }
    if(!activePlan(s,h)||p!==s.daily.pair||dialog.open||failedSave)return;
    if(before!==JSON.stringify([s.inbox,s.transactions,s.excluded,s.rules])){u.error='Your plan changed during sync. Check again to finish.';return}
    if(ids.length){
     s.transactions=next.transactions;s.inbox=next.inbox;s.daily=info;
     changed=true;persist('Daily inbox updated');await queued;
     if(!activePlan(s,h)||failedSave||stored()!==activeRaw)return;
     await request(p,'ack',{ids});
    }
    if(u.names.length||!more)break;
   }
   u.checked=new Date().toLocaleTimeString('en-CA',{hour:'numeric',minute:'2-digit',timeZone:'America/Toronto'});
   if(!changed&&manual&&!u.names.length&&activePlan(s,h))toast('No new deliveries');
  }catch(e){
   u.error=e?.gone?'This connection has been revoked. Disconnect here before setting up a new one.':'Sync could not finish. Your saved records are still here. Check again when connected.';
  }finally{
   u.busy=false;
   if(ui===u)repaint();
  }
 }
 function start(){
  ui=session();
  if(handle&&state.daily.pair)void sync();
 }
 function automatic(){
  if(!demo&&handle&&state.daily.pair&&!document.hidden&&!dialog.open&&!ui.names.length&&
   !pendingSaves&&['Overview','Inbox'].includes(page)&&Date.now()-ui.attempt>=300000)void sync();
 }
 globalThis.addEventListener?.('focus',automatic);
 globalThis.setInterval?.(automatic,60000);
 function mapping(){
  const names=ui.names.slice();
  const existing=accounts().filter(n=>!state.inbox.aliases.some(a=>a.account===n));
  modal('Match accounts',`<p>Match each nickname to the account you already use in Cove. Existing statement records will be checked for overlap. This starts automatic imports.</p>
    ${names.map((n,i)=>`<label>${esc(n)}${select('account'+i,[['','Choose an account'],...existing.map((a,j)=>[String(j),a]),['new','Create a new label · '+n]],'',n)}</label>`).join('')}
    ${submit('Match and sync',btn('close','Cancel'))}`,async v=>{
     const mapped=names.map((name,i)=>{
      const key=v['account'+i];
      if(key==='new'&&accounts().some(a=>a.toLowerCase()===name.toLowerCase()))throw Error('That label already exists. Choose the existing account.');
      const account=key==='new'?name:key&&existing[Number(key)];
      if(!account)throw Error('Choose an account for each nickname.');
      return {name,account};
     });
     const current=state;
     try{state.inbox=Inbox.validate({...state.inbox,aliases:[...state.inbox.aliases,...mapped]})}
     catch{throw Error('Each nickname needs its own Cove account.')}
     ui.names=[];save('Accounts matched');await queued;
     if(!failedSave&&state===current)await sync();
    });
 }
 function decide(id){
  const item=state.inbox.held.find(t=>t.id===id);
  if(!item)return;
  const r=item.row;
  const related=state.transactions.filter(t=>t.account===r.account&&Math.abs(t.amount-r.amount)<.005&&Math.abs(Date.parse(t.date)-Date.parse(r.date))<=7*86400000).slice(0,8);
  modal('Check this entry',`<p>${esc(item.reason)}</p><strong>${esc(r.description)} · ${money(r.amount,true)}</strong>
   <p>${esc(r.account)} · ${dateLabel(r.date)} · ${r.amount>0?'Outflow':'Credit'}</p>
   ${related.length?`<small>Same amount already recorded nearby</small>${related.map(t=>`<p>${esc(t.description)} · ${dateLabel(t.date)} · ${esc(t.category)}</p>`).join('')}`:''}
   <label>Category${select('choice',cats,r.category,'Category')}</label>
   <label>Decision${select('decision',[['','Choose an action'],['add','Add as a separate entry'],['skip','Skip this entry']],'','Decision')}</label>
   ${submit('Confirm',btn('close','Cancel'))}`,v=>{
    if(!['add','skip'].includes(v.decision))throw Error('Choose an action.');
    Inbox.resolve(state,id,v.decision==='add'?v.choice:null);save(v.decision==='add'?'Entry added':'Entry skipped');
   });
 }
 async function disconnect(){
  if(ui.busy)return;
  const s=state,p=s.daily.pair,h=handle;
  modal('Disconnect Grok?',`<p>This revokes the upload key and removes undelivered reports. Imported records, balances, account matches and items for review stay in your plan.</p>
   ${submit('Disconnect',btn('close','Cancel'))}`,async()=>{
    try{await request(p,'revoke')}catch{throw Error('Could not confirm disconnection. Try again.')}
    if(!activePlan(s,h))return;
    state.daily=blank();ui=session();save('Upload key revoked');
   });
 }
 async function copy(kind){
  const p=state.daily.pair;
  if(!p||failedSave)return;
  const value=kind==='key'?'Bearer cove_'+p.write:kind==='url'?endpoint:kind==='setup'?setupMessage:instructions;
  try{await navigator.clipboard.writeText(value);toast(kind==='key'?'Paste only into Grok’s secure field':'Copied')}
  catch{modal('Copy to Grok',`<p>${kind==='key'?'Keep private. Use only Grok’s secure Authorization field.':'Copy this into Grok.'}</p><textarea readonly rows="6">${esc(value)}</textarea>`)}
 }
 async function act(a,v){
  if(a==='dailyConnect')return connect();
  if(a==='dailyCheck')return sync(true);
  if(a==='dailyCopy')return copy(v);
  if(a==='dailyMap')return mapping();
  if(a==='dailyReview')return decide(v);
  if(a==='dailyDisconnect')return disconnect();
 }
 function view(){
  const {pair:p,tested,report,last}=state.daily;
  const {held,balances,aliases}=state.inbox;
  const checking=ui.busy;
  const clip=(title,id)=>btn('dailyCopy',title,'','pill',id);
  const setup=`<div class="dailySteps">
   <div><b>1</b><div><strong>Send the setup message</strong><p>Open your primary Grok Bot with an empty message box. Check that it’s the bot with your bank sessions, then send the draft.</p>
    <div class="dailyCopies"><a class="dailyOpen" href="${esc(grokLink)}" rel="noreferrer noopener">Open Grok Bot ${ic('arrow',15)}</a>${clip('Copy setup message','setup')}</div>
    <details><summary>Preview message</summary><p>${esc(setupMessage)}</p></details>
    <p>If the app doesn’t open or you use a different bot, copy the message into that chat.</p></div></div>
   <div><b>2</b><div><strong>Provide the key privately</strong><p>When Grok requests the full Authorization value, paste it only into its secure secret card or the connector’s Authorization field. Never paste the key into chat.</p>
    ${clip('Copy header value','key')}
    <details><summary>Set up manually</summary><p>In Grok Bot on desktop, open Connect apps → Add a custom connector. Name it Cove and choose Remote HTTPS.</p>
    ${clip('Copy server URL','url')}<p>Add a header named <strong>Authorization</strong>. Copy the header value above, paste it with Bearer included, and save. Then send the routine instructions with Cove selected.</p>
    ${clip('Copy routine instructions','prompt')}</details></div></div>
   <div><b>3</b><div><strong>Confirm the connection</strong><p>After Grok sends a test, choose Check now. Look for “Test received” and match each account once when the first daily report arrives.</p></div></div></div>`;
  return `<div class="dailyGrid"><div class="dailyColumn">
   <section class="dailyHero"><small>${p?'TD + Amex · '+(report?'Report received':tested?'Test received':'Awaiting Grok'):'TD + Amex · Nightly updates'}</small>
    <h2>${!p?'Connect Grok Bot':ui.names.length?'Match your accounts':report?'Activity for '+dateLabel(report):tested?'Connection verified':'Ready to pair'}</h2>
    <p>${!p?'Send new activity directly from your Grok routine. Unlock your saved plan to sync it. No email search or bank login in Cove.':ui.names.length?'Choose which Cove account goes with each incoming nickname.':report?esc(last):tested?'No account data came with the test. Waiting for your first daily summary.':'Add the connector in Grok Bot and send a test to verify the link.'}</p>
    ${!handle?btn('protect','Save this plan first','lock'):failedSave?'<p>Save failed. Export an encrypted backup before continuing.</p>':checking?'<span role="status">Working…</span>':p?`${ui.names.length?btn('dailyMap','Match accounts','user'):btn('dailyCheck','Check now','refresh')}${ui.checked?' <small>Checked at '+esc(ui.checked)+' ET</small>':''}`:btn('dailyConnect','Create upload key','lock')}
   </section>
   ${ui.error?`<div class="notice" role="alert">${esc(ui.error)}</div>`:''}
   ${held.length?`<section><h2>Review · ${held.length}</h2><p>These entries stay out of your budget until you confirm them.</p>${held.slice(0,30).map(({id,reason,row:r})=>btn('dailyReview',`<span class="grow"><strong>${esc(r.description)}</strong><small>${esc(reason)}</small><small>${esc(r.account)} · ${dateLabel(r.date)}</small></span><b>${hidden?'••••':money(r.amount,true)}</b>${ic('right')}`,'','plain dailyEntry',id)).join('')}</section>`:''}
   ${balances.length?`<section><h2>Reported balances</h2><p>Positive credit card balances show amounts owed. These snapshots stay separate from spending and net worth.</p>
     ${balances.map(b=>`<div class="row dailyEntry"><span class="grow"><b>${esc(b.account)}</b><small>${dateLabel(b.date)}</small></span><b>${hidden?'••••':money(b.balance,true)}</b></div>`).join('')}</section>`:''}
   ${p&&handle&&!failedSave?`<section>${report||tested?`<details><summary>Connector setup</summary>${setup}</details>`:`<h2>One-time setup</h2>${setup}`}</section>`:''}
  </div><div class="dailyColumn">
   <section><h2>What gets added</h2>
   <p>Recognized posted purchases and refunds in CAD sync when you unlock Cove. Pending items wait until Grok reports them as posted.</p>
   <p>Unusual charges, possible overlaps, payments, transfers, deposits and amounts over $100 go to review. Exact repeats are skipped.</p>
   ${p?`<small>Accepting new postings from ${dateLabel(p.since)}</small>`:''}</section>
   ${aliases.length?`<section><h2>Account matches</h2>${aliases.map(a=>`<p>${esc(a.name)} → ${esc(a.account)}</p>`).join('')}</section>`:''}
   <section><h2>Private delivery</h2><p>The connector can send reports only. The receiving service processes them over HTTPS and encrypts them before storage. Your decryption key stays in your saved plan.</p>
   <p>Cove removes queued reports after saving. Uncollected reports expire after about 14 days. Open this browser regularly and keep an encrypted backup.</p>
   ${p&&handle&&!checking?btn('dailyDisconnect','Disconnect Grok','','link bad'):''}</section>
   </div></div>`;
 }
 globalThis.Daily={blank,validate,view,act,sync,start,status,generate,openPacket};
})();
