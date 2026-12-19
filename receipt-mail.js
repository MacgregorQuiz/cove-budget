(() => {
 'use strict';
 const blank=()=>({checked:'',seen:[],paused:false});
 const validId=id=>typeof id==='string'&&/^[0-9a-f]{12,24}$/.test(id);
 const stamp=v=>typeof v==='string'&&v.length===24&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
 function validate(value){
   if(value===undefined)return blank();
   if(!value||!Array.isArray(value.seen)||value.seen.length>5000||!value.seen.every(validId)||
     (value.checked!==''&&!stamp(value.checked))||typeof value.paused!=='boolean')throw Error('Invalid receipt settings.');
   return {checked:value.checked,seen:[...new Set(value.seen)],paused:value.paused};
 }
 function remember(row){
   if(!validId(row[1]))return;
   const pref=state.receiptMail;
   pref.seen=[...new Set([...pref.seen,row[1]])].slice(-5000).sort();
 }
 function integrate(plan,batch){
   if(batch?.ok!==true||!stamp(batch.checked)||!Array.isArray(batch.orders))throw Error('Invalid delivery.');
   const pref=plan.receiptMail;
   if(pref.checked&&batch.checked<pref.checked)throw Error('Older delivery.');
   const rows=Receipts.validate(batch.orders);
   if(!rows.every(r=>validId(r[1])))throw Error('Missing message ID.');
   const seen=new Set(pref.seen);
   const fresh=rows.filter(r=>!seen.has(r[1]));
   const known=new Set(plan.receipts.map(r=>JSON.stringify([r[0],r[2],r[3]])));
   const next=Receipts.merge(plan.receipts,fresh.filter(r=>!known.has(JSON.stringify([r[0],r[2],r[3]]))));
   const n=next.length-plan.receipts.length;
   if(batch.checked===pref.checked&&!fresh.length)return null;
   for(const r of fresh)seen.add(r[1]);
   return {orders:next,n,pref:{checked:batch.checked,seen:[...seen].slice(-5000).sort(),paused:false}};
 }
 let busy=false, nextTry=0, owner=null, issue='';
 function panel(){
   if(!DeviceSync.linked())return '<div class="notice">Gmail delivery requires your synced plan. '+(DeviceSync.hosted()?btn('cloudMenu','Device sync','refresh','link'):'')+'</div>';
   const {paused,checked}=state.receiptMail;
   const date=checked?new Date(checked).toLocaleDateString('en-CA',{month:'short',day:'numeric',year:'numeric',timeZone:'America/Toronto'}):'';
   const old=checked&&Date.now()-Date.parse(checked)>35*86400000;
   const label=paused?'Automatic import paused':busy?'Checking receipts…':issue||(
     checked?(old?'Check the receipt schedule · ':'')+'Last Gmail scan · '+date:'Waiting for the first Gmail delivery');
   return '<div id="receiptDelivery"><strong>'+esc(label)+'</strong><p>Amazon.ca order emails arrive in batches. Check now collects the latest batch.</p>'+
     (busy?'':(paused?'':btn('receiptMailCheck','Check now','refresh','link'))+btn('receiptMailPause',paused?'Resume import':'Pause import','','link'))+'</div>';
 }
 function paint(){
   if(!demo&&page==='Receipts'&&!dialog.open){
     const el=document.querySelector('#receiptDelivery');
     if(el&&el.replaceWith)el.outerHTML=panel();
   }
 }
 function ready(){
   return !!handle&&!demo&&DeviceSync.linked()&&DeviceSync.ready()&&!pendingSaves&&!failedSave&&!dialog.open&&!Daily.busy()&&!document.hidden&&stored()===activeRaw;
 }
 async function check(force=false){
   if(handle!==owner){owner=handle;nextTry=0;issue=''}
   if(busy||demo||!handle||state.receiptMail.paused||(!force&&Date.now()<nextTry))return;
   if(!ready()){if(force)toast('Finish syncing your plan, then check again.');return}
   const s=state,h=handle,raw=activeRaw;
   busy=true;issue='';paint();
   try{
     const batch=await DeviceSync.receiptBatch();
     if(state!==s||handle!==h||activeRaw!==raw||!ready()||s.receiptMail.paused){
       if(force&&handle===h)toast('Your plan changed. Check again after it finishes syncing.');
       return;
     }
     const change=integrate(s,batch);
     if(change){
       s.receipts=change.orders;s.receiptMail=change.pref;
       save(change.n?change.n+' Amazon order'+(change.n===1?'':'s')+' added to Receipts':'Receipt check saved',true);
       await queued;
       if(handle!==h||failedSave||!await DeviceSync.confirmDelivery())throw Error('Save pending');
     }else if(force)toast('Latest receipt batch already collected.');
     nextTry=Date.now()+6*3600000;
   }catch{
     if(handle===h){issue='Receipt sync incomplete · Retry';nextTry=Date.now()+300000;if(force)toast('Check your connection and plan sync, then retry.')}
   }finally{busy=false;paint()}
 }
 function act(a){
   if(demo||!DeviceSync.linked())return;
   if(a==='receiptMailCheck')return check(true);
   if(a==='receiptMailPause'&&!busy){
     state.receiptMail.paused=!state.receiptMail.paused;
     nextTry=0;issue='';save(state.receiptMail.paused?'Automatic import paused':'Automatic import resumed');
   }
 }
 globalThis.ReceiptMail={blank,validate,remember,integrate,check,act,panel};
})();