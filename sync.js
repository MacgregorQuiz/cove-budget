// One encrypted plan per protected deployment. Revisions and the retry flag
// live beside local ciphertext. The write credential lives inside it.
(() => {
 'use strict';
 let current=null, trusted=false, trustError=false, preparing=false;
 const hosted=()=>globalThis.location?.origin==='https://cove-budget.vercel.app';
 const active=c=>!!c&&current===c&&c.owner===handle&&!demo;
 const clean=c=>active(c)&&!failedSave&&!pendingSaves&&!c.dirty&&!c.conflict&&!c.error&&stored()===activeRaw;
 const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
 const validKey=k=>typeof k==='string'&&/^[a-f0-9]{64}$/.test(k);
 const request=async body=>{
  if(!hosted())throw Error('Open the private Fiorino site to sync.');
  const r=await fetch('/api/plan',{method:'POST',headers:{'Content-Type':'application/json','X-Cove-Sync':'1'},
   redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000),body:JSON.stringify(body)});
  if(!r.ok)throw Object.assign(Error('Sync unavailable'),{status:r.status});
  const out=await r.json().catch(()=>{throw Object.assign(Error('Expected an authenticated response'),{status:401})});
  if(out?.ok!==true||typeof out.rev!=='string'||out.rev.length>256||
    (body.action==='write'&&!out.rev)||(out.unchanged&&(!out.rev||body.rev!==out.rev)))throw Error('Invalid response');
  return out;
 };
 const read=rev=>request({action:'read',rev});
 const failure=e=>e?.status===413?'Plan too large for sync. Export a backup.':
  e?.status===400?'Fiorino could not validate the saved revision. Keep your copy and retry.':
  e?.status===409?'Another copy changed. Checking for edits before retrying.':
  e?.name==='OperationError'||e?.message==='Different plan key.'?'The cloud plan uses another password. Keep this device’s backup and open the correct synced plan.':
  e?.status===403||e?.status===401?'Session expired or plan access changed. Reopen Fiorino and check your Vercel sign-in.':
  e?.status===503?'Cloud storage is unavailable. Your encrypted copy stays here and Fiorino will retry.':
  e?.name==='TimeoutError'?'Sync timed out. Changes are saved here and will retry automatically.':
  e?.status?'Sync service returned '+e.status+'. Your local edits are safe. Fiorino will retry.':
  'Fiorino could not reach your private plan. Reopen the site to refresh your Vercel sign-in. Saved edits will retry.';
 async function readCloud(){
  try{return await read('')}catch(e){throw Error(failure(e))}
 }
 function status(){
  const c=current;
  if(failedSave)return 'Local save failed';
  if(trustError)return 'Check device access';
  if(!c)return 'Sync devices';
  if(c.conflict)return 'Review two versions';
  if(c.error)return c.dirty?'Saved here · Retry sync':'Check sync';
  if(c.busy||c.dirty||pendingSaves)return 'Syncing…';
  return c.checked?'Synced':'Checking sync…';
 }
 function paint(){
  const el=$('#cloudState');
  if(!el||!hosted()||!handle)return;
  el.textContent=status();
  el.className='cloudLabel'+(current?.error||current?.conflict||trustError||failedSave?' alertSync':'');
 }
 function badge(){
  return hosted()&&handle?'<button type="button" class="cloudPill" data-act="cloudMenu">'+ic('refresh',14)+'<span id="cloudState" class="cloudLabel">'+esc(status())+'</span></button>':'';
 }
 const meta=(rev,dirty)=>({rev,dirty});
 const record=(secret,rev,dirty)=>({owner:handle,secret,rev,dirty,base:dirty?null:structuredClone(state),
   checked:0,error:'',busy:null,conflict:null});
 function start(data,remembered){
  trusted=!!remembered;trustError=false;current=null;
  if(handle&&data&&validKey(data._syncKey)&&hosted()){
   const m=PlanStore.revision();
   if(m)current=record(data._syncKey,m.rev,m.dirty);
  }
 }
 function wrap(data){
  if(active(current))data._syncKey=current.secret;
  return data;
 }
 function writing(){
  if(active(current))return meta(current.rev,true);
 }
 function saved(){
  const c=current;
  if(!active(c))return;
  c.dirty=true;c.conflict=null;paint();
  setTimeout(()=>{if(active(c))void flush()},0);
 }
 function canApply(c,raw,force=false){
  return active(c)&&!failedSave&&!pendingSaves&&activeRaw===raw&&stored()===raw&&
   (force||(!dialog.open&&!Daily.busy()));
 }
 async function install(c,raw,remote,next,merged,force=false){
  const env=merged?await Vault.seal(c.owner,wrap(structuredClone(merged))):remote.envelope;
  return PlanStore.run(()=>{
   if(!canApply(c,raw,force))return false;
   const m=meta(remote.rev,!!merged);
   // A deliberate choice between divergent versions always retains the other.
   activeRaw=force&&!merged?PlanStore.replace(env,raw,m):PlanStore.write(env,raw,m,force?remote.envelope:null);
   c.rev=remote.rev;c.dirty=m.dirty;c.base=next;c.conflict=null;
   state=merged||structuredClone(next);
   if(force)dialog.close();
   Daily.reset();viewCount=100;selectedMerchant='';
   if(page==='Detail')page='Budgets';
   render();
   return true;
  });
 }
 async function accepted(c,raw,rev,snapshot){
  return PlanStore.run(()=>{
   if(!active(c)||stored()!==activeRaw)return false;
   const dirty=activeRaw!==raw;
   PlanStore.write(JSON.parse(activeRaw),activeRaw,meta(rev,dirty));
   c.rev=rev;c.dirty=dirty;c.base=snapshot;c.checked=Date.now();c.error='';
   return true;
  });
 }
 async function reconcile(c,raw,remote){
  if(!remote.rev||!remote.envelope)throw Error('No saved copy');
  const obj=await Vault.resume(remote.envelope,c.owner);
  if(obj.data._syncKey!==c.secret)throw Error('Plan changed');
  if(!active(c)||activeRaw!==raw||pendingSaves)return false;
  const next=validate(obj.data,true);
  if(remote.envelope.ciphertext===JSON.parse(raw).ciphertext){
   return accepted(c,raw,remote.rev,next);
  }
  if(!canApply(c,raw))return false;
  let merged=null;
  if(c.dirty){
   merged=c.base&&Reconcile.merge(c.base,state,next);
   if(!merged){c.conflict={remote,next,raw};return false}
   merged=validate(merged,true);
  }
  return install(c,raw,remote,next,merged);
 }
 async function exchange(c){
  for(let attempt=0;attempt<4;attempt++){
   await queued;
   if(!active(c)||c.conflict||failedSave||pendingSaves)return false;
   if(stored()!==activeRaw){c.error='Another tab saved changes. Reopen Fiorino.';return false}
   const raw=activeRaw;
   const rev=c.rev;
   if(c.dirty){
    const snapshot=structuredClone(state);
    try{
     const res=await request({action:'write',rev,secret:c.secret,envelope:JSON.parse(raw)});
     if(!await accepted(c,raw,res.rev,snapshot))return false;
     if(clean(c))return true;
     continue;
    }catch(e){if(e.status!==409)throw e}
   }
   const remote=await read(rev);
   if(!active(c))return false;
   if(raw!==activeRaw||pendingSaves)continue;
   if(!remote.unchanged&&!await reconcile(c,raw,remote))return false;
   c.checked=Date.now();c.error='';
   if(!c.dirty)return clean(c);
  }
  return false;
 }
 async function flush(){
  const c=current;
  if(!active(c))return !c;
  if(c.conflict)return false;
  if(c.busy)return c.busy;
  c.busy=exchange(c).catch(e=>{if(active(c))c.error=failure(e);return false})
   .finally(()=>{c.busy=null;if(active(c))paint()});
  paint();
  return c.busy;
 }
 async function confirmDelivery(){
  const c=current;
  if(!c)return !preparing;
  if(c.dirty||c.busy)await flush();
  return clean(c);
 }
 async function openSession(){
  const c=current;
  if(c&&!await flush())return;
  if(!preparing&&(!c||active(c))){
   await Daily.start();
   if(c&&active(c)){await BankFeed.check();if(active(c))void ReceiptMail.check()}
  }
 }
 async function receiptBatch(){
  const c=current;
  if(!c||!clean(c)||!hosted())throw Error('Plan unavailable');
  const res=await fetch('/api/receipts',{method:'POST',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(25000),
    headers:{'Content-Type':'application/json','X-Cove-Receipts':'1'},body:JSON.stringify({secret:c.secret})});
  if(!res.ok||!active(c))throw Error('No batch');
  return res.json();
 }
 function tick(){
  if(active(current)&&!dialog.open&&!document.hidden&&!pendingSaves&&!Daily.busy()&&!current.conflict)void flush().then(async ok=>{
   if(ok){await BankFeed.check();void ReceiptMail.check()}
  });
 }
 for(const name of ['focus','online','pageshow'])globalThis.addEventListener?.(name,tick);
 document.addEventListener('visibilitychange',()=>{if(document.hidden){if(current?.dirty)void flush()}else tick()});
 globalThis.setInterval?.(tick,60000);
 async function remember(h){
  trustError=false;
  try{await Trusted.remember(h);if(h===handle)trusted=true}
  catch{if(h===handle){trustError=true;trusted=false;toast('Could not remember this browser. Your password still works.')}}
  if(h===handle){resetLock();paint()}
  try{await globalThis.navigator?.storage?.persist?.()}catch{}
 }
 async function forget(){
  try{await Trusted.forget()}catch{throw Error('Could not remove the saved key. Close other Fiorino tabs and try again.')}
  trusted=false;trustError=false;resetLock();
 }
 function trustChoice(checked=true){
  if(Passcode.enabled())return '';
  return '<label class="syncChoice"><input type="checkbox" name="trust" '+(checked?'checked':'')+'><span><b>Remember this private device</b><small>Anyone with access to this browser can open your budget. Lock now removes quick access.</small></span></label>';
 }
 function promoteTrust(){
  if(!handle)return;
  modal('Remember this device?',trustChoice()+submit('Save preference',btn('close','Cancel')),async v=>{
   if(v.trust)await remember(handle);else await forget();
   dialog.close();if(trustError)menu();else render()
  });
 }
 async function autoOpen(raw){
  const env=JSON.parse(raw);
  const key=await Trusted.read(env.salt);
  if(!key)return false;
  try{
   const obj=await Vault.resume(env,key);
   if(!demo||stored()!==raw||dialog.open)return true;
   loadPlan(validate(obj.data,true),key,undefined,raw,obj.data,true);
   return true;
  }catch{return false}
 }
 async function link(v){
  const expected=PlanStore.read();
  const form=dialog.querySelector('form');
  if(expected&&!v.replace)throw Error('Confirm that you want to keep the current copy as your previous plan.');
  let remote;
  try{remote=await read('')}catch{throw Error('Could not reach your saved plan. Check your connection and Vercel sign-in.')}
  if(!remote.rev||!remote.envelope)throw Error('Start sync on the computer with your latest plan first.');
  let obj;
  try{obj=await Vault.open(remote.envelope,v.password)}catch{throw Error('Enter the Fiorino password used on the computer that started sync.')}
  if(!validKey(obj.data._syncKey))throw Error('Invalid synced plan.');
  const next=validate(obj.data,true);
  await queued;
  if(!dialog.open||dialog.querySelector('form')!==form||failedSave||pendingSaves)return;
  const raw=await PlanStore.run(()=>{
   if(!dialog.open||dialog.querySelector('form')!==form||expected!==stored())throw Error('The local plan changed. Try again.');
   return PlanStore.replace(remote.envelope,expected,meta(remote.rev,false));
  });
  loadPlan(next,obj.handle,undefined,raw,obj.data,false);
  if(v.trust)await remember(obj.handle);
  else await forget();
  toast(trustError?'Synced. This browser could not remember your key.':'Your devices share one plan.');
 }
 function join(){
  if(!hosted()||failedSave||pendingSaves||current?.dirty)return;
  if(current){menu();return}
  const exists=!!stored();
  const replace=exists?'<label class="syncChoice"><input name="replace" type="checkbox" required><span>Keep this device’s saved plan as the previous copy and open the synced one. Local edits won’t merge.</span></label>':'';
  const warning=!demo&&!handle?'<p>Switching closes your unsaved session. Save any edits first.</p>':'';
  modal('Open synced plan',intro('Use your computer’s Fiorino password once. Your budget and new daily reports will stay in sync.')+warning+
   field('password','Fiorino password','','password','autocomplete="current-password" required')+replace+trustChoice()+submit('Open synced plan',btn('close','Cancel')),link);
 }
 async function begin(trust){
  if(!hosted()||!handle||current||failedSave||preparing||pendingSaves||Daily.busy())throw Error('Wait for your plan to finish saving, then try again.');
  const h=handle,raw=activeRaw,form=dialog.querySelector('form');
  const stillHere=()=>h===handle&&dialog.open&&dialog.querySelector('form')===form&&activeRaw===raw&&!pendingSaves;
  preparing=true;
  try{
   let existing;
   try{existing=await read('')}catch{throw Error('Sync is unavailable. Check your internet connection and Vercel sign-in.')}
   if(!stillHere())return;
   if(existing.rev){join();return}
   const secret=random();
   const env=await Vault.seal(h,{...state,_syncKey:secret});
   const ok=await PlanStore.run(()=>{
    if(!stillHere())return false;
    activeRaw=PlanStore.write(env,raw,meta('',true));
    current=record(secret,'',true);
    return true;
   });
   if(!ok)return;
   dialog.close();render();
   if(trust)await remember(h);
   if(await flush())toast('Synced. Open Fiorino on your other device.');
   else if(current)menu();
  }finally{preparing=false}
 }
 const intro=message=>'<div class="syncIntro">'+ic('refresh',22)+'<div><b>One budget across your devices</b><p>'+message+'</p></div></div>';
 function setup(){
  if(!handle||!hosted())return;
  if(current){menu();return}
  modal('Sync this plan',intro('Start on the computer with your latest TD reports. Fiorino saves the encrypted plan in your private cloud storage.')+
   '<p>On your phone, choose <strong>Open synced plan</strong> and enter the same Fiorino password once. Keep that password for recovery.</p>'+
   (trusted?'':trustChoice())+submit('Start sync',btn('cloudJoin','Open existing sync')),v=>begin(!!v.trust));
 }
 function menu(){
  if(!current){setup();return}
  const c=current;
  const info=c.conflict?'Two devices changed the same part of the plan. Choose the version to use. Fiorino saves the other version under My plan → Open previous encrypted plan.':
   c.error|| (c.dirty?'Your changes are saved here. Sync will retry automatically.':Passcode.enabled()?'Changes save automatically. Your passcode unlocks this plan on your other devices.':'Changes save automatically. On your other device, choose Open synced plan and use your Fiorino password once.');
  modal('Device sync',intro(esc(info))+
   (trustError?'<p class="error">This browser could not keep the key. Use a regular browser window with site storage enabled.</p>':'')+
   (c.conflict?'<div class="choices">'+btn('cloudOther','Use synced version','refresh')+btn('cloudMine','Use this device’s version','lock')+btn('export','Export local backup','down')+'</div>':
    '<p>'+esc(status())+(c.checked?' · Last checked '+new Date(c.checked).toLocaleTimeString('en-CA',{hour:'numeric',minute:'2-digit'}):'')+'</p>'+
    '<div class="choices">'+btn('cloudNow','Sync now','refresh')+(Passcode.enabled()?btn('pinSettings','Set or change passcode','lock'):trusted?btn('cloudForget','Stop remembering this device','lock'):btn('cloudTrust','Remember this device','lock'))+'</div>')+
   '<p>Open cove-budget.vercel.app on your other device. Keep your original password for recovery.</p>');
 }
 async function act(a){
  if(a==='cloudMenu')return menu();
  if(a==='cloudJoin')return join();
  if(a==='cloudTrust')return promoteTrust();
  if(a==='cloudForget'){try{await forget();dialog.close();render();toast('Password required next time.')}catch(e){toast(e.message)}return}
  if(a==='cloudNow'){
   dialog.close();
   if(await flush())toast('Up to date');else if(!dialog.open)menu();
   return;
  }
  if(['cloudMine','cloudOther'].includes(a)&&current?.conflict){
   const c=current,{remote,next,raw}=c.conflict;
   if(await install(c,raw,remote,next,a==='cloudMine'?structuredClone(state):null,true)){
    if(await flush())Daily.start();
   }else toast('Your plan changed. Open sync again.');
  }
 }
 async function boot(){
  const special=location.hash==='#sync'&&hosted();
  const raw=stored();
  if(special)history.replaceState(null,'',location.pathname+location.search);
  let remembered=false;
  if(raw){
   try{remembered=!!globalThis.indexedDB&&await autoOpen(raw)}catch{}
  }
  if(remembered){
   if(special&&handle&&!current)setup();
   return;
  }
  if(!demo||dialog.open)return;
  if(special&&!PlanStore.revision()){
   if(!raw){join();return}
   try{
    const r=await read('');
    if(!demo||dialog.open)return;
    if(r.rev){join();return}
   }catch{}
  }
  if(raw&&stored()===raw)unlock(null,false,special);
 }
 globalThis.DeviceSync=Object.freeze({start,openSession,receiptBatch,saved,wrap,writing,flush,confirmDelivery,
  remember,forget,trustChoice,trusted:()=>trusted,linked:()=>!!current,
  readCloud,bankReports:()=>clean(current)?Passcode.api('reports',{secret:current.secret}):Promise.reject(Error('Sync first')),
  ready:()=>!preparing&&(!current||clean(current)),hosted,badge,boot,setup,join,menu,act,paint});
})();
