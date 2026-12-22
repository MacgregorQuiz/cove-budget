// Local nearest-neighbour regression and a separate, opt-in browser language model.
// No financial network requests, telemetry, key handling or stored prompts.
(() => {
 'use strict';
 const flexible=['Social','Dining','Shopping','Entertainment'];
 const day=s=>Date.parse(s+'T00:00:00Z')/86400000;
 const iso=i=>new Date(i*86400000).toISOString().slice(0,10);
 const mean=a=>a.reduce((t,x)=>t+x,0)/a.length;
 const dollars=c=>Math.round(c)/100;
 const cents=v=>Math.round(v*100);

 // One observation per week. Each training pair uses the previous four weeks
 // and the *next* recorded week's result. No future data in a prediction.
 function predict(rows,asOf){
  const end=day(asOf);
  if(!Number.isInteger(end))return {status:'sparse'};
  const weeks=Array.from({length:104},(_,i)=>({end:end-7*(103-i),seen:false,spend:0,n:0,parts:[0,0,0,0]}));
  let latest='';
  for(const t of rows){
   const diff=end-day(t.date);
   if(!Number.isInteger(diff)||diff<0||diff>=weeks.length*7||!Number.isFinite(t.amount)||!t.amount||
    ['Transfers','Income','Investments'].includes(t.category))continue;
   if(t.date>latest)latest=t.date;
   const w=weeks[103-Math.floor(diff/7)], index=flexible.indexOf(t.category);
   if(t.amount>0)w.seen=true;
   if(index<0)continue;
   w.spend+=cents(t.amount);
   w.parts[index]+=cents(t.amount);
   if(t.amount>0)w.n++;
  }
  if(!latest||end-day(latest)>3)return {status:'stale',latest};
  const features=i=>{
   const ws=weeks.slice(i-4,i);
   if(ws.length!==4||ws.some(w=>!w.seen))return null;
   return [ws[3].spend,mean(ws.map(w=>w.spend)),ws[3].n,mean(ws.map(w=>w.n)),
     ...flexible.map((_,j)=>mean(ws.map(w=>w.parts[j])))];
  };
  // Standardize using the training fold only, then fit a distance-weighted
  // kNN regressor. Correct for the different units of spend and frequency.
  function fit(data,x){
   const scale=x.map((_,j)=>{
    const mu=mean(data.map(o=>o.x[j]));
    return Math.sqrt(mean(data.map(o=>(o.x[j]-mu)**2)))||1
   });
   const neighbours=data.map(o=>({...o,d:Math.hypot(...x.map((v,j)=>(o.x[j]-v)/scale[j]))}))
    .sort((a,b)=>a.d-b.d||b.end-a.end).slice(0,Math.min(7,Math.ceil(Math.sqrt(data.length))));
   const weights=neighbours.map(o=>1/(.25+o.d));
   const estimate=mean(neighbours.map((o,i)=>o.y*weights[i]))/mean(weights);
   return {value:Math.max(0,Math.round(estimate)),neighbours}
  }
  const x=features(weeks.length);
  const train=[];
  for(let i=4;i<weeks.length;i++){
   const f=features(i),w=weeks[i];
   if(f&&w.seen)train.push({x:f,end:w.end,y:w.spend})
  }
  if(!x||train.length<8||train.filter(t=>t.y>0).length<4)return {status:'sparse',latest,samples:train.length};
  const errors=[];
  for(let i=Math.max(8,train.length-8);i<train.length;i++){
   const forecast=fit(train.slice(0,i),train[i].x);
   errors.push(Math.abs(train[i].y-forecast.value))
  }
  const {value,neighbours}=fit(train,x);
  return {status:'ready',latest,estimate:dollars(value),samples:train.length,tests:errors.length,
    error:errors.length?dollars(mean(errors)):null,start:iso(end+1),end:iso(end+7),
    similar:neighbours.map(n=>({date:iso(n.end),spend:dollars(n.y)}))};
 }

 // Allocate an experiment in integer cents. A 20% cap keeps any target
 // from implicitly requiring the user to eliminate a whole category.
 function allocate(categories,target){
  const pool=categories.filter(c=>flexible.includes(c.category)&&c.spend>0)
   .map(c=>({...c,cap:Math.floor(cents(c.spend)/5)})).filter(c=>c.cap>0);
  pool.sort((a,b)=>Math.max(0,b.spend-b.average)-Math.max(0,a.spend-a.average)||b.cap-a.cap);
  let remaining=Math.max(0,cents(target));
  const ideas=[];
  for(const c of pool){
   const cut=Math.min(remaining,c.cap);
   if(cut>0)ideas.push({category:c.category,cut:dollars(cut),budget:dollars(cents(c.spend)-cut),count:c.count});
   remaining-=cut
  }
  return {ideas,remaining:dollars(remaining)}
 }

 const tabs=[['save','Where can I save?'],['change','What changed?'],['week','Next 7 days']];
 let active='save',amount=100;
 const cutoff=()=>month===current?today:add(month,1)+'-01';
 function displayDate(){
  return month===current?today:iso(day(cutoff())-1)
 }
 const detail=c=>btn('advisorDetail',esc(c)+ic('arrow',14),'','link',c);
 function movers(data){
  const list=data.categories.map(c=>({...c,diff:c.spend-c.average}))
   .sort((a,b)=>b.diff-a.diff).filter(c=>c.diff>0.005).slice(0,3);
  if(!data.months)return empty('No prior expense months in this range. Choose a longer comparison period below.');
  if(!list.length)return empty('No recorded categories increased over the selected prior average.');
  return `<p>Biggest increases against ${data.months} observed months${data.partial?' through the same day':''}. The merchant amount is included in the change.</p>
   ${list.map(c=>{
    const d=Drivers.compare(state.transactions,month,c.category,{lookback,day:data.partial?CheckView.cover().day:31});
    const lead=d.drivers[0],avg=d.priorRows.filter(t=>t.amount>0).length/data.months;
    return `<div class="advRow"><div>${detail(c.category)}<small>${c.count} purchases vs ${+avg.toFixed(1)} on average${lead?.delta>0?' · '+esc(lead.name)+' '+delta(lead.delta,true):''}</small></div><b class="bad">${delta(c.diff,true)}</b></div>`
   }).join('')}`
 }
 function experiment(data){
  const plan=allocate(data.categories,amount);
  return `<div class="advForm"><label for="advAmount">My savings target</label><input type="number" min="0.01" max="1000000" step=".01" id="advAmount" value="${amount}">${btn('advisorApply','Try target','','primary')}</div>
   <div class="advError bad" role="alert"></div>
   <p>${plan.ideas.length?`Try saving <strong>${money(amount-plan.remaining,true)}</strong> in a similar ${data.partial?'month-to-date period':'month'}. Start with categories that rose the most.`:'No positive flexible spending recorded for these dates.'}</p>
   ${plan.ideas.map(c=>{
     const prior=data.categories.find(x=>x.category===c.category),avg=prior.spend/Math.max(c.count,1);
     return `<div class="advRow"><div>${detail(c.category)}<small>${money(prior.spend,true)} recorded → ${money(c.budget,true)} target. ${c.count>1&&avg>=c.cut?'One less purchase at the usual size could cover it.':'Try spending '+money(Math.ceil(c.cut*100/Math.max(c.count,1))/100,true)+' less per purchase.'}</small></div><b class="good">−${money(c.cut,true)}</b></div>`
   }).join('')}
   <small>${plan.remaining>0?money(plan.remaining,true)+' remains outside this experiment. ':''}Each cut is capped at 20% of net Social, Dining, Shopping or Entertainment spend. This scenario leaves budgets unchanged.</small>`
 }
 function nextWeek(){
  const result=predict(state.transactions,displayDate());
  if(result.status!=='ready')return `<p>${result.status==='stale'?'Recent activity may be missing.':'There aren’t enough comparable weeks to fit the model.'}${result.latest?' Latest recorded expense on '+dateLabel(result.latest)+'.':''}</p>
   <small>Estimates require recent purchases and at least eight complete training examples. Each uses four consecutive weeks with recorded purchases plus a fifth week for the outcome. The target experiment works with less history.</small>`;
  const {estimate,tests,error,similar}=result;
  const max=Math.max(1,...similar.map(x=>x.spend));
  return `<div class="advForecast"><div><small>Estimated flexible spending</small><strong>${money(estimate)}</strong>
    <span>${dateLabel(result.start)} – ${dateLabel(result.end)}</span>
    <p>${tests?`Off by ${money(error,true)} on average in ${tests} earlier test ${tests===1?'week':'weeks'}.`:'Too little history to test accuracy.'} ${tests&&error>=estimate*.5?'Large errors relative to this estimate. Treat it cautiously.':''}</p></div>
    <div><b>Similar weeks ended</b>${similar.map(o=>`<div class="advMatch"><small>${dateLabel(o.date)}</small>${bar(100*o.spend/max,'#405588')}<span>${money(o.spend)}</span></div>`).join('')}</div></div>
    <details><summary>How this model works</summary><p>On your device, a nearest-neighbour model compares the last four weeks of spending and purchase counts with ${result.samples} historical examples from up to two years. The following week’s net spend in Social, Dining, Shopping and Entertainment is weighted by similarity. Each test uses only earlier examples. Error is the mean absolute difference from recorded spending.</p><p>Weeks with no purchases are skipped. Missing accounts, special occasions and incomplete imports can distort the result. This estimate is separate from safe-to-spend cash.</p></details>`
 }
 function body(){
  if(month>current)return empty('Choose this month or a past month to review recorded activity.');
  if(active==='week')return nextWeek();
  const data=insightData();
  if(!data.categories.length)return empty('Choose a month with recorded expenses to get tailored suggestions.');
  return active==='change'?movers(data):experiment(data)
 }
 function view(){
  return `<section id="advisor" class="advisor"><div class="row"><h2>Financial coach</h2><small class="advLocal">${ic('lock',14)} On this device</small></div>
   ${Questions.box()}
   <div class="advTabs">${tabs.map(([key,label])=>`<button type="button" aria-pressed="${active===key}" data-act="advisorTab" data-val="${key}">${label}</button>`).join('')}</div>
   <div class="advBody" aria-live="polite">${body()}</div>
   <div class="coachChoices"><button type="button" data-act="advisorDevice" hidden>Write a review on this device</button>${btn('askAI','Cloud AI or ChatGPT','Insights','link')}<small>Review totals before sharing</small></div>
   <div id="localAnswer" role="status" hidden></div></section>`
 }
 function choose(key){
  if(!tabs.some(([k])=>k===key))return;
  active=key;
  document.querySelectorAll('#advisor .advTabs button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.val===key)));
  $('.advBody').innerHTML=body()
 }
 function setTarget(n){
  if(Number.isFinite(n)&&n>0&&n<=1e6){amount=n;choose('save')}
 }
 function target(){
  const input=$('#advAmount');
  if(!input.checkValidity()||!input.value||!(+input.value>0)){$('.advError').textContent='Enter a target between $0.01 and $1,000,000 with up to two decimals.';return}
  amount=+input.value;
  $('.advBody').innerHTML=body()
 }
 // Ask before initiating an optional browser-managed model download.
 const options={expectedInputs:[{type:'text',languages:['en']}],expectedOutputs:[{type:'text',languages:['en']}]};
 async function detect(){
  const button=$('[data-act="advisorDevice"]');
  if(!button||!globalThis.LanguageModel)return;
  try{
   const status=await LanguageModel.availability(options);
   if(!button.isConnected)return;
   if(['downloadable','downloading'].includes(status)){
    button.dataset.act='advisorSetup';
    button.textContent=status==='downloading'?'Check model download':'Set up browser AI';
    button.hidden=false
   }else if(status==='available')button.hidden=false
  }catch{}
 }
 function setup(){
  modal('Set up browser AI',`<p>Your browser can run a language model on this device. The optional download may use several gigabytes. Use Wi-Fi and check your available disk space first.</p>
   <p>After setup, choose <strong>Write a review on this device</strong> to generate a review of rounded flexible spending totals. This download contains no plan data.</p>
   <p id="modelStatus" role="status"></p>${submit('Download browser model',btn('close','Cancel'))}`,async (_,form)=>{
    const status=form.querySelector('#modelStatus');
    const controller=new AbortController();
    const stop=()=>controller.abort();
    dialog.addEventListener('close',stop,{once:true});
    let session;
    try{
     status.textContent='Preparing the on-device model…';
     session=await LanguageModel.create({...options,signal:controller.signal,monitor(m){
      m.addEventListener('downloadprogress',e=>{status.textContent='Downloading the model · '+Math.round(100*e.loaded)+'%'})
     }});
     if(!form.isConnected||controller.signal.aborted)return;
     const button=$('[data-act="advisorSetup"]');
     if(button){button.dataset.act='advisorDevice';button.textContent='Write a review on this device'}
     dialog.close();toast('Browser AI is ready. Select Write a review on this device.')
    }catch{
     if(form.isConnected){status.textContent='';throw Error('The browser model could not be prepared. Check available disk space and your connection. Ask Fiorino still works.')}
    }finally{dialog.removeEventListener('close',stop);session?.destroy()}
   })
 }
 async function generate(){
  const button=$('[data-act="advisorDevice"]'),out=$('#localAnswer');
  if(!button||button.disabled||!out)return;
  const data=coachSummary(insightData(),flexible);
  out.hidden=false;
  if(!data.categories.length||month>current){out.textContent='Select a month with recorded flexible spending.';return}
  button.disabled=true;
  out.textContent='Writing an on-device AI review…';
  let session;
  try{
   if(await LanguageModel.availability(options)!=='available')throw Error();
   const signal=AbortSignal.timeout(40000);
   session=await LanguageModel.create({...options,signal});
   const reply=await session.prompt(portablePrompt(data)+' Use plain text under 110 words. No investing or tax advice.',{signal});
   if(!reply?.trim())throw Error();
   out.textContent=reply.trim()+'\n\nOn-device AI · Check estimates against your records.'
  }catch{out.textContent='The browser model is unavailable. The local savings and spending tools above are still ready.'}
  finally{session?.destroy();button.disabled=false}
 }
 globalThis.Advisor={predict,allocate,view,choose,target,setTarget,detect,setup,generate};
})();
