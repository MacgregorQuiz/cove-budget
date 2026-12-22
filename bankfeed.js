// Direct deliveries are independent of the legacy MCP inbox. Both share
// exact-match detection, transfer exclusions and the same review queue.
(() => {
 'use strict';
 const blank=()=>({checked:'',td:'',amex:'',paused:false});
 let busy=false,owner=null,nextTry=0,problem='',connected=false,tested=false;
 function reset(){owner=null;nextTry=0;problem='';connected=tested=false}
 function validate(v){
  if(v===undefined)return blank();
  const date=x=>x===''||typeof x==='string'&&/^20\d\d-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x));
  if(!v||!date(v.td)||!date(v.amex)||typeof v.paused!=='boolean'||typeof v.checked!=='string'||
    v.checked!==''&&(!Number.isFinite(Date.parse(v.checked))||new Date(v.checked).toISOString()!==v.checked))throw Error('Check delivery history.');
  return {td:v.td,amex:v.amex,checked:v.checked,paused:v.paused};
 }
 const key=s=>s.trim().toLowerCase().replace('american express','amex').replace(/\W+/g,' ');
 function alias(name,labels,aliases){
  const clean=key(name);
  const matches=labels.filter(x=>key(x)===clean);
  if(matches.length===1)return matches[0];
  const product=['aeroplan','cash back','cobalt','chequing','rewards visa','first class travel'].find(k=>clean.includes(k));
  const hit=product?labels.filter(x=>key(x).includes(product)&&key(x).split(' ')[0]===clean.split(' ')[0]):[];
  if(hit.length===1)return hit[0];
  if(hit.length>1||matches.length>1)throw Error('Several accounts match the same nickname. Use a unique product name.');
  return name;
 }
 async function integrate(s,batch,today){
  if(!batch?.ok||!Array.isArray(batch.reports)||batch.reports.length>81)throw Error('Invalid report delivery.');
  const current=validate(s.bankFeed);
  if(!batch.checked||current.paused||current.checked>=batch.checked)return null;
  const pref=validate({...current,checked:batch.checked});
  const next={inbox:structuredClone(s.inbox),transactions:s.transactions.slice(),rules:s.rules,excluded:s.excluded,note:s.note};
  const labels=[...new Set(next.transactions.map(t=>t.account))];
  let added=0,held=0;
  for(const raw of batch.reports){
   const report=Inbox.parse(raw,today);
   for(const a of report.accounts){
    if(a.balance!==null||a.transactions.some(t=>t.status!=='posted'||!['purchase','refund'].includes(t.type)))throw Error('Unexpected report type.');
    const bank=/^td/i.test(a.name)?'td':'amex';
    if(report.asOf>pref[bank])pref[bank]=report.asOf;
    const existing=next.inbox.aliases.find(t=>key(t.name)===key(a.name));
    if(existing){a.name=existing.name;continue}
    const account=alias(a.name,labels);
    const mapped=next.inbox.aliases.find(t=>key(t.account)===key(account));
    if(mapped)a.name=mapped.name;
    else next.inbox.aliases.push({name:a.name,account});
   }
   const counts=await Inbox.merge(next,report,today);
   added+=counts.added;held+=counts.held;
  }
  return {pref,inbox:next.inbox,transactions:next.transactions,added,held};
 }
 const available=()=>Passcode.enabled()&&!demo&&!!handle&&DeviceSync.linked();
 const ready=()=>available()&&DeviceSync.ready()&&!dialog.open&&!failedSave&&!pendingSaves&&
  !Daily.busy()&&!document.hidden&&stored()===activeRaw;
 function status(){
  if(state.bankFeed.paused)return 'Bank updates paused';
  if(problem)return 'Check bank updates';
  if(busy)return 'Checking purchases…';
  if(!state.bankFeed.td&&!state.bankFeed.amex)return tested?'MoneyBOT test received':connected?'Waiting for MoneyBOT':'Bank updates';
  return ['TD','Amex'].map(n=>n+' '+(state.bankFeed[n.toLowerCase()]?dateLabel(state.bankFeed[n.toLowerCase()]).split(',')[0]:'waiting')).join(' · ');
 }
 function panel(){
  if(!available())return '';
  const {td,amex,paused}=state.bankFeed;
  const stamp=d=>d?'Report through '+dateLabel(d):'No report yet';
  return '<section id="bankPanel"><h2>MoneyBOT purchases</h2><div class="bankDates">'+
   '<span>TD<small>'+stamp(td)+'</small></span><span>Amex<small>'+stamp(amex)+'</small></span></div>'+
   '<p role="status">'+esc(problem||(paused?'Automatic import is paused.':busy?'Checking for purchases…':
    !connected?'Waiting for a verified sender.':!td&&!amex?tested?'Test received. Waiting for the first report.':'Waiting for the first test.':
    'Posted purchases and refunds sync after unlock. Pending items stay out of spending.'))+'</p>'+
   (busy?'':(paused?'':btn('bankFeedCheck','Check now','refresh','link'))+btn('bankFeedPause',paused?'Resume updates':'Pause updates','','link'))+'</section>';
 }
 function paint(){
  if(!available()||dialog.open)return;
  const x=document.querySelector('#bankPanel'),d=document.querySelector('#dailyStatus');
  if(page==='Inbox'&&x?.replaceWith)x.outerHTML=panel();
  if(page==='Overview'&&d)d.innerHTML=Daily.status();
 }
 async function check(manual=false){
  if(!available()||busy||state.bankFeed.paused)return;
  if(owner!==handle){reset();owner=handle}
  if(!manual&&Date.now()<nextTry)return;
  if(!ready()){if(manual)toast('Finish syncing your plan first.');return}
  const s=state,h=handle,raw=activeRaw;
  const unchanged=()=>h===handle&&state===s&&!s.bankFeed.paused&&raw===activeRaw&&ready();
  busy=true;problem='';paint();
  try{
   const batch=await DeviceSync.bankReports();
   if(!unchanged())return;
   connected=!!batch.connected;tested=!!batch.tested;
   const change=await integrate(s,batch,torontoToday());
   if(!unchanged())return;
   nextTry=Date.now()+300000;
   if(change){
    s.bankFeed=change.pref;s.inbox=change.inbox;s.transactions=change.transactions;
    save('MoneyBOT · '+change.added+' added · '+change.held+' to review',true);
    await queued;
    if(handle===h&&!failedSave)await DeviceSync.confirmDelivery();
   }else if(manual)toast('No new posted purchases.');
  }catch{
   if(handle===h){problem='Delivery could not be checked. Your saved entries are intact. Fiorino will retry.';nextTry=Date.now()+60000}
  }finally{busy=false;paint()}
 }
 function act(a){
  if(!available())return;
  if(a==='bankFeedCheck')return check(true);
  if(a==='bankFeedPause'){state.bankFeed.paused=!state.bankFeed.paused;nextTry=0;save('Bank updates '+(state.bankFeed.paused?'paused':'resumed'))}
 }
 globalThis.BankFeed=Object.freeze({blank,validate,reset,integrate,act,check,status,panel});
})();
