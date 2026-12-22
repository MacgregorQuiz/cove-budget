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
 const setupMessage=`Use my installed Cove connector at ${endpoint}. Run test_connection once now without account data. If it fails or Cove is unavailable, stop and report the error. Never request a key in chat. Only after success, add submit_daily_summary to my existing 9 PM Toronto routine. Keep email delivery unchanged. Use my existing read-only TD and Amex sessions, no email search. Each night send current CAD balances and new CAD postings since the last run, including newly settled items. Use posting dates, stable product nicknames, positive amounts and the correct transaction type. A card payment credits the card and is a transfer from chequing. Flag duplicates and unusual charges on the original row. No backfill, account numbers, credentials, statements or personal details. Never guess, change accounts or move money. Confirm the test and routine update separately. Tell me if an account or delivery fails.`;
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
  if(Passcode.enabled()&&DeviceSync.linked()&&!ui.error&&!ui.names.length&&!held)
   return btn('nav',esc(BankFeed.status()),'refresh','link','Inbox');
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
  if(!DeviceSync.ready()){
   if(!await DeviceSync.flush()||!DeviceSync.ready()||!activePlan(s,h)||u.busy||dialog.open)return;
  }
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
     // Both devices must see this receipt before the inbox can discard it.
     if(!await DeviceSync.confirmDelivery()||!activePlan(s,h)||stored()!==activeRaw)return;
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
  if(handle&&state.daily.pair)return sync();
 }
 function automatic(){
  if(!demo&&handle&&state.daily.pair&&!document.hidden&&!dialog.open&&!ui.names.length&&
   !pendingSaves&&DeviceSync.ready()&&['Overview','Inbox'].includes(page)&&Date.now()-ui.attempt>=300000)void sync();
 }
 globalThis.addEventListener?.('focus',automatic);
 globalThis.setInterval?.(automatic,60000);
 function mapping(){
  const names=ui.names.slice();
  const existing=accounts().filter(n=>!state.inbox.aliases.some(a=>a.account===n));
  modal('Match accounts',`<p>Match each nickname to the account you already use in Fiorino. Existing statement records will be checked for overlap. This starts automatic imports.</p>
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
     catch{throw Error('Each nickname needs its own Fiorino account.')}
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
  const value=kind==='webhook'?endpoint.replace('/mcp','/purchases'):kind==='key'?'Bearer cove_'+p.write:kind==='url'?endpoint:kind==='header'?'Authorization':setupMessage;
  try{await navigator.clipboard.writeText(value);toast(kind==='key'?'Copied. Paste only in the Authorization value field.':'Copied')}
  catch{
   if(kind==='key')return toast('Copy failed. Allow clipboard access for Fiorino and try again.');
   modal('Copy to Grok',`<p>Copy this into Grok.</p><textarea readonly rows="6">${esc(value)}</textarea>`);
  }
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
  const direct=Passcode.enabled()&&DeviceSync.linked();
  const optional=direct&&!ui.error&&!ui.names.length;
  const checking=ui.busy;
  const clip=(title,id)=>btn('dailyCopy',title,'','pill',id);
  const setup=`<div class="dailySteps">
   <div><b>1</b><div><strong>Set up manually in Grok Bot</strong>
    <p>In the desktop app, open <b>Connect apps</b> and scroll to the bottom of the app list. Choose <b>Add a custom connector</b>, name it <b>Cove</b> and select <b>Remote HTTPS</b>.</p>
    <div class="dailyField"><div><small>Server URL</small><code>${esc(endpoint)}</code></div>${clip('Copy server URL','url')}</div>
   </div></div>
   <div><b>2</b><div><strong>Add one HTTP header</strong>
    <p>Under <b>HTTP headers</b>, use the first row. Paste the private value only in the <b>Value</b> box beside Authorization. It already includes <b>Bearer</b>. Never paste it in chat.</p>
    <div class="dailyField"><div><small>Key</small><code>Authorization</code></div>${clip('Copy header name','header')}</div>
    <div class="dailyField"><div><small>Value</small><code aria-label="Hidden upload key">Bearer ••••••••</code></div>${clip('Copy header value','key')}</div>
    <p>Leave <b>Client ID</b> blank and choose <b>Add plugin</b>. If Cove is already installed, skip to the test.</p>
   </div></div>
   <div><b>3</b><div><strong>Test the connection</strong>
    <p>Send this draft to the bot that runs your 9 PM Toronto summary. If another bot opens, use <b>Copy setup message</b> in the correct conversation. The draft asks Grok to test delivery before updating the routine.</p>
    <div class="dailyCopies"><a class="dailyOpen" href="${esc(grokLink)}" rel="noreferrer noopener">Open Grok Bot ${ic('arrow',15)}</a>${clip('Copy setup message','setup')}</div>
    <details><summary>Preview message</summary><p>${esc(setupMessage)}</p></details>
    <p>After the test, select <b>Check now</b> above. Look for <b>Test received</b>. Match your accounts when the first daily report arrives.</p>
   </div></div></div>`;
  return `<div class="dailyGrid"><div class="dailyColumn">
   ${BankFeed.panel()}
   ${optional?'<details class="optionalInbox"><summary>Optional Grok connector</summary><p>MoneyBOT delivers directly. You can skip this separate setup.</p>':''}
   <section class="dailyHero"><small>${p?'TD + Amex · '+(report?'Report received':tested?'Test received':'Awaiting Grok'):'TD + Amex · Nightly updates'}</small>
    <h2>${!p?'Connect Grok Bot':ui.names.length?'Match your accounts':report?'Activity for '+dateLabel(report):tested?'Connection verified':'Ready to pair'}</h2>
    <p>${!p?'Send new activity directly from your Grok routine. Unlock your saved plan to sync it. No email search or bank login in Fiorino.':ui.names.length?'Choose which Fiorino account goes with each incoming nickname.':report?esc(last):tested?'Your test arrived without account data. Confirm the routine in Grok while Fiorino waits for the first daily report.':'Your upload key is ready. Add Cove in Grok Bot’s desktop settings, then send the test message below.'}</p>
    ${!handle?btn('protect','Save this plan first','lock'):failedSave?'<p>Save failed. Export an encrypted backup before continuing.</p>':checking?'<span role="status">Working…</span>':p?`${ui.names.length?btn('dailyMap','Match accounts','user'):btn('dailyCheck','Check now','refresh')}${ui.checked?' <small>Checked at '+esc(ui.checked)+' ET</small>':''}`:btn('dailyConnect','Create upload key','lock')}
   </section>
   ${optional?'</details>':''}
   ${ui.error?`<div class="notice" role="alert">${esc(ui.error)}</div>`:''}
   ${held.length?`<section><h2>Review · ${held.length}</h2><p>These entries stay out of your budget until you confirm them.</p>${held.slice(0,30).map(({id,reason,row:r})=>btn('dailyReview',`<span class="grow"><strong>${esc(r.description)}</strong><small>${esc(reason)}</small><small>${esc(r.account)} · ${dateLabel(r.date)}</small></span><b>${hidden?'••••':money(r.amount,true)}</b>${ic('right')}`,'','plain dailyEntry',id)).join('')}</section>`:''}
   ${balances.length?`<section><h2>Reported balances</h2><p>Positive credit card balances show amounts owed. These snapshots stay separate from spending and net worth.</p>
     ${balances.map(b=>`<div class="row dailyEntry"><span class="grow"><b>${esc(b.account)}</b><small>${dateLabel(b.date)}</small></span><b>${hidden?'••••':money(b.balance,true)}</b></div>`).join('')}</section>`:''}
   ${p&&handle&&!failedSave?`<section><details><summary>Optional direct delivery</summary>
    <p>For a bot that supports HTTPS POST, use your upload authorization header and the same CAD report fields as the Cove connector. Send a test with <code>{"test":true}</code>.</p>
    <div class="dailyField"><div><small>Webhook URL</small><code>https://cove-daily-mtkboo.vercel.app/api/purchases</code></div>${clip('Copy webhook','webhook')}</div>
    ${setup}</details></section>`:''}
  </div><div class="dailyColumn">
   <section><h2>What gets added</h2>
   <p>Recognized posted purchases and refunds in CAD sync when you unlock Fiorino. Pending items wait until Grok reports them as posted.</p>
   <p>Unusual charges, possible overlaps, payments, transfers, deposits and amounts over $100 go to review. Exact repeats are skipped.</p>
   ${p?`<small>Accepting new postings from ${dateLabel(p.since)}</small>`:''}</section>
   ${aliases.length?`<section><h2>Account matches</h2>${aliases.map(a=>`<p>${esc(a.name)} → ${esc(a.account)}</p>`).join('')}</section>`:''}
   <section><h2>Private delivery</h2><p>The sender can upload reports only. Fiorino encrypts them before storage.</p>
   ${direct?'<p>Direct reports stay in private storage for up to 30 days. Pausing imports leaves the nightly sender running.</p>':''}
   ${!direct||p?'<p>The optional connector removes queued reports after saving. Its uncollected reports expire after about 14 days.</p>':''}
   ${p&&handle&&!checking?btn('dailyDisconnect',direct?'Disconnect optional connector':'Disconnect Grok','','link bad'):''}</section>
   </div></div>`;
 }
 globalThis.Daily={blank,validate,view,act,sync,start,status,generate,openPacket,busy:()=>ui.busy,reset:()=>{ui=session();BankFeed.reset()}};
})();
