// A fresh phone fetches the private plan directly. A linked device always
// opens its own encrypted copy first, including edits waiting for upload.
(() => {
 'use strict';
 const enabled=()=>DeviceSync.hosted()&&globalThis.isSecureContext===true;
 function issue(status){
  if(status===401)return 'Incorrect passcode. After five failed attempts, use your Fiorino password to set a new one.';
  if(status===429)return 'Passcode locked. Choose Reset passcode and verify your Fiorino password.';
  if(status===409)return 'Another device just updated access. Try again.';
  if(status===404)return 'No synced plan is available yet. Start sync on the computer with your budget.';
  if(status===403)return 'Check your Vercel sign-in and make sure this is the synced plan.';
  return 'Can’t reach Fiorino. Reopen the private site to refresh your sign-in or use your password for a saved copy.';
 }
 async function api(action,fields={}){
  let r;
  try{
   r=await fetch('/api/bridge',{method:'POST',headers:{'Content-Type':'application/json','X-Cove-Bridge':'1'},
    body:JSON.stringify({action,...fields}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(30000)});
   const result=await r.json();
   if(r.ok&&result?.ok===true)return result;
  }catch{throw Error(issue(0))}
  throw Error(issue(r.status));
 }
 function entry(name,title){
  return field(name,title,'','password','inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" autocomplete="off" class="pinDigits" required');
 }
 const password=()=>field('password','Current Fiorino password','','password','autocomplete="current-password" required');
 const pinForm=()=>entry('pin','Choose a six-digit passcode')+entry('confirm','Confirm passcode');
 function validatePin(v){
  if(!/^[0-9]{6}$/.test(v.pin||''))throw Error('Enter exactly six digits.');
  if(v.pin!==v.confirm)throw Error('The passcodes don’t match.');
 }
 async function set(env,v,check){
  validatePin(v);
  let request;
  try{request=await Vault.enrol(env,v.password,v.pin)}catch{throw Error('Check your current Fiorino password and synced plan.')}
  if(!check())return false;
  await api('enroll',request);
  if(check())await DeviceSync.forget();
  return check();
 }
 function settings(){
  if(!handle||!DeviceSync.linked())return;
  const owner=handle,raw=activeRaw;
  modal('Set or change passcode','<p>Use the same six digits on your phone and computer. Keep your Fiorino password for recovery.</p>'+
   password()+pinForm()+submit('Save passcode',btn('close','Cancel')),async v=>{
    const form=dialog.querySelector('form');
    const valid=()=>handle===owner&&activeRaw===raw&&dialog.open&&form===dialog.querySelector('form');
    if(await set(JSON.parse(raw),v,valid)){dialog.close();resetLock();toast('Passcode enabled on your synced devices.')}
   });
 }
 function screen(mode,forceCloud=false,note=''){
  const raw=PlanStore.read(),linked=!!raw&&!!PlanStore.revision();
  const local=linked||!!raw&&!forceCloud;
  if(local&&!linked)return unlock();
  if(!demo&&handle&&linked)return settings();
  const reset=mode==='enroll',pin=mode==='pin';
  const title=reset?'Set your passcode':pin?'Unlock Fiorino':'Open synced plan';
  const desc=reset?'Verify your existing Fiorino password once. Your new passcode will work on both devices.':
   pin?'Enter your six-digit passcode.':local?'Unlock your saved budget. Pending changes will retry automatically.':'Fiorino will load your budget and save an encrypted copy on this device.';
  const replace=raw&&!local?'<label class="syncChoice"><input type="checkbox" name="replace" required><span>Keep this device’s separate plan as a previous copy. Its changes won’t merge automatically.</span></label>':'';
  const inputs=pin?entry('pin','Passcode'):password()+(reset?pinForm():'');
  const action=reset?'Save and open Fiorino':pin?'Unlock':'Open budget';
  const choices=(pin||reset?btn('pinPassword','Use Fiorino password','','link'):'' )+
   (!reset?btn('pinSetup',pin?'Reset passcode':'Set a passcode','','link'):'')+
   (raw&&!local?btn('unlock','Open local copy','','link'):'');
  modal(title,'<div class="pinIntro">'+ic('lock',20)+'<p>'+esc(desc)+'</p></div>'+
   (note?'<p class="pinNote">'+esc(note)+'</p>':'')+replace+inputs+submit(action)+
   '<div class="pinLinks">'+choices+'</div>',async v=>{
    const form=dialog.querySelector('form'),h=handle;
    const valid=()=>h===handle&&dialog.open&&dialog.querySelector('form')===form;
    if(raw&&!local&&!v.replace)throw Error('Confirm that Fiorino should keep your local plan as the previous copy.');
    if(reset)validatePin(v);
    if(!local&&(failedSave||pendingSaves))throw Error('Finish saving your local changes first.');
    if(stored()!==raw)throw Error('This device changed in another tab. Reopen Fiorino.');
    let remote=null;
    if(!local){
     remote=await DeviceSync.readCloud();
     if(!remote.rev||!remote.envelope)throw Error(issue(404));
    }
    if(!valid())return;
    const env=local?JSON.parse(raw):remote.envelope;
    let obj;
    if(pin)obj=await Vault.withPin(env,v.pin,x=>api('unlock',x));
    else{
     try{obj=await Vault.open(env,v.password)}catch{throw Error('Check the original Fiorino password used to start sync.')}
    }
    if(!/^[0-9a-f]{64}$/.test(obj.data?._syncKey||''))throw Error('This copy is missing its sync link. Open the synced plan.');
    const next=validate(obj.data,true);
    if(!valid())return;
    if(reset&&!await set(env,v,valid))return;
    if(!reset)await DeviceSync.forget();
    if(!valid())return;
    const installed=await PlanStore.run(()=>{
     if(!valid()||stored()!==raw)throw Error('The saved copy changed. Reopen Fiorino.');
     return local?raw:PlanStore.replace(env,raw,{rev:remote.rev,dirty:false});
    });
    if(!valid())return;
    await loadPlan(next,obj.handle,undefined,installed,obj.data,false);
   });
 }
 async function boot(forceCloud=false){
  if(!enabled())return;
  const raw=stored(),linked=!!raw&&!!PlanStore.revision();
  if(location.hash==='#sync'){
   forceCloud=true;history.replaceState(null,'',location.pathname+location.search);
  }
  if(raw&&!linked&&!forceCloud){unlock();return}
  const flag=$('#startState');
  if(flag)flag.textContent='Checking your synced plan…';
  let info;
  try{info=await api('status')}catch(e){
   if(!demo||dialog.open)return;
   if(flag)flag.textContent=e.message;
   return screen('password',true,e.message);
  }
  if(!demo||dialog.open||raw!==stored())return;
  if(flag)flag.textContent=info.exists?'Your synced plan is available.':'No synced plan found.';
  if(!info.exists){
   if(raw)return unlock();
   if(forceCloud)screen('password',true,issue(404));
   return;
  }
  // Let an already trusted computer finish sending queued edits before
  // the first PIN is set. After enrolment no remembered key can auto-open.
  if(linked&&!info.pin&&globalThis.indexedDB){
   const env=JSON.parse(raw),remembered=await Trusted.read(env.salt);
   if(remembered&&demo&&!dialog.open&&raw===stored()){
    let obj;
    try{obj=await Vault.resume(env,remembered)}catch{}
    if(obj?.data?._syncKey&&demo&&!dialog.open&&raw===stored()){
     await loadPlan(validate(obj.data,true),remembered,undefined,raw,obj.data,true);
     if(handle===remembered&&DeviceSync.linked()&&!dialog.open){
      if(DeviceSync.ready())settings();else DeviceSync.menu();
     }
     return;
    }
   }
  }
  screen(info.pin&&!info.blocked?'pin':'enroll',true,info.blocked?issue(429):'');
 }
 function act(a){
  if(a==='pinSettings')return settings();
  if(a==='pinSetup')return screen('enroll',true);
  if(a==='pinPassword')return screen('password',true);
 }
 globalThis.Passcode=Object.freeze({enabled,boot,settings,screen,api,act});
})();
