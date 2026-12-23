'use strict';
let trimRate=10;
const optionalCategories=['Dining','Social','Shopping','Entertainment'];
function insightData(){
 const coverage=CheckView.cover(),{day}=coverage;
 const limits=limitsAt(month);
 const transactions=state.transactions.filter(t=>t.date<=today);
 const analysis=Savings.analyse({...state,transactions,budgets:limits},month,{day,lookback});
 // Round the overall average once, independently of the category averages.
 let priorCents=0;
 const matched=new Set();
 const categories=expenses.map(category=>{
  const c=Drivers.compare(transactions,month,category,{lookback,day});
  for(const t of c.priorRows){
   priorCents+=Math.round(t.amount*100);
   matched.add(t.date.slice(0,7));
  }
  return {category,spend:c.current,average:c.average,limit:limits[category]||0,
   count:c.rows.filter(t=>t.amount>0).length,entries:c.rows.length,priorEntries:c.priorCount,change:c.delta}
 });
 const eligible=categories.filter(c=>c.entries>0).sort((a,b)=>b.spend-a.spend);
 const ranked=categories.filter(c=>c.entries||c.priorEntries).sort((a,b)=>b.spend-a.spend||Math.abs(b.change)-Math.abs(a.change));
 const averageCents=matched.size&&eligible.length?Math.round(priorCents/analysis.months):null;
 return {...analysis,categories:eligible,ranked,averageCents,matched:matched.size,coverage}
}
function estimateTrim(available,pct){
 const cents=available.reduce((total,c)=>total+Math.round(100*Math.max(0,c.spend)),0);
 return Math.round(cents*pct/100)/100
}
function trimLabels(available,partial){
 const amount=estimateTrim(available,trimRate),g=state.goals.find(g=>g.target>g.saved&&(!g.deadline||g.deadline>=today)),gap=g?g.target-g.saved:0;
 return `<b>${money(amount,true)}</b><span>${partial?'across the days shown':'in a similar month'}</span>
 ${gap?`<small>That could cover ${Math.min(100,+(amount/gap*100).toFixed(1))}% of the remaining ${money(gap,true)} for ${esc(g.name)}.</small>`:''}`
}
function savingsPanel(data){
 const {opportunities:ideas,categories,partial,months}=data;
 const flexible=categories.filter(c=>optionalCategories.includes(c.category)&&c.spend>0);
 const total=sum(flexible,'spend');
 const list=ideas.map(o=>`<article class="idea">
 <div class="row"><strong class="inline">${badge(o.category)}${o.category}</strong><b class="good">${money(o.saving,true)} less</b></div>
 <p>${esc(o.explanation)}${!partial&&o.limit&&o.target>o.limit?' That still exceeds your limit by '+money(o.target-o.limit,true)+'.':''}</p>
 <div class="inline">${btn('idea',`Review ${esc(o.merchant)}${ic('arrow',15)}`,'','link',o.category)}${btn('detail','Category trend','Budgets','link',o.category)}</div></article>`).join('');
 const shown=partial?'through day '+CheckView.cover().day:'for the selected month';
 return `<section class="section"><div class="row reviewToolbar"><h2>Where you could save</h2>${rangeButtons()}</div>
 ${CheckView.reportNote()}<p>Compared with ${months} of ${lookback} prior months with recorded spending${partial?' over the same days':''}. Results use the transactions you’ve added. Missing activity can affect comparisons.</p>
 <div class="ideaGrid"><div class="ideas">
 ${list||`<p>${categories.length?'No clear spike in flexible spending. Check recurring charges for services you no longer use.':'No expenses recorded for this month. Choose a month with activity.'}</p>`}
 ${ideas.length?'<small>Each target closes half the gap to a prior average or limit, capped at 20% of spending and the amount at the highlighted merchant. These are experiments only.</small>':''}
 </div>
 <div class="trim"><h2>What if I spent less?</h2>${flexible.length?`<p>You spent ${money(total,true)} on ${new Intl.ListFormat('en-CA').format(flexible.map(c=>c.category.toLowerCase()))} ${shown}.</p>
 <label for="trimRate" class="row">Try reducing these purchases by <strong id="trimPct">${trimRate}%</strong></label>
 <input type="range" id="trimRate" min="0" max="50" step="1" value="${trimRate}">
 <output id="trimResult">${trimLabels(flexible,partial)}</output>
 <small>This estimate overlaps with the category suggestions. It leaves your plan unchanged.</small>`:'<p>Select a month with recorded dining, shopping, entertainment or social activity to test a cut.</p>'}
 ${btn('budgets','Edit my budgets','edit','link')}</div></div></section>`
}
function insightsView(){
 const data=insightData(),months=patternMonths();
 return `${coveragePanel()}${monthlyReview(months.at(-1),data)}${Advisor.view()}${savingsPanel(data)}${Lifestyle.view()}${cashPanel(months)}${patternPanel(months)}${checkPanel()}
 <section class="section"><div class="row reviewToolbar"><h2>Optional cloud review</h2>${btn('askAI','Preview totals','Insights','primary')}</div>
 <p>Use ChatGPT with a copied summary or send selected totals to the configured cloud model. Hosted reviews require an active provider account. Your on-device coach runs independently.</p></section>`
}
function compareIdea(categoryName){
 const target=insightData().opportunities.find(o=>o.category===categoryName);
 if(!target)return;
 drill(categoryName);selectedMerchant=target.merchant;render();
 $('#purchases').scrollIntoView({behavior:'smooth'})
}
function showFlow(m){
 const rows=monthRows(m).filter(t=>t.date<=today&&(t.category==='Income'||expenses.includes(t.category)));
 const flow=patternMonths().find(r=>r.month===m);
 if(!flow)return;
 const fmt=v=>v===null?'—':money(v/100,true);
 modal(mName(m)+' cash flow',`<div class="stats">${stat('Income',fmt(flow.income))}${stat('Spending',fmt(flow.spend))}${stat('Difference',fmt(flow.difference))}</div><p>Only recorded income and expenses are included. A dash means no records on that side.</p>
 ${btn('goto','Review this month','arrow','link',m)}${table(rows)}`,null,true)
}
// Only these fields can leave the page, after an explicit preview and submit.
function coachSummary(data,chosen){
 return {months:data.months,partial:data.partial,categories:data.categories.filter(c=>chosen.includes(c.category)).map(c=>({
  category:c.category,spend:Math.round(c.spend),average:Math.round(c.average),limit:Math.max(0,Math.round(c.limit)),count:c.count
 }))}
}
function portablePrompt(summary){
 const heading=`Review the following personal spending figures in whole Canadian dollars. Give me two concrete ways to reduce flexible spending, each with a small dollar target and an action to try next week. Spend is after refunds and count is purchases. Compare against ${summary.months} prior months with expense records${summary.partial?' through the same day only. This is a partial month. Do not extrapolate to month-end':'. Some accounts may have incomplete coverage'}. Limits are monthly. Ignore zero limits and absent history. Do not assume income or recurring charges.`;
 return heading+'\n'+JSON.stringify(summary)
}
async function coachPreview(){
 const data=insightData();
 if(!data.categories.length)return modal('Cloud review','<p>Choose a month with expense records first.</p>');
 const preview=coachSummary(data,expenses);
 modal('AI spending review',`<p>Choose the figures to share. The review uses ${preview.months} earlier months with spending and marks this period as ${preview.partial?'month to date':'a full calendar month'}. Figures are rounded to whole CAD. Limits include rollovers. A $0 limit is ignored, including a limit fully used by a rollover.</p>
 <div class="scroll"><table class="shareTable"><thead><tr><th>Include</th><th>Spent</th><th>Prior avg.</th><th>Limit</th><th>Purchases</th></tr></thead><tbody>
 ${preview.categories.map(c=>`<tr><td><label class="check"><input type="checkbox" name="chosen" value="${c.category}" ${optionalCategories.includes(c.category)?'checked':''}>${c.category}</label></td>
 <td>${money(c.spend)}</td><td>${preview.months?money(c.average):'—'}</td><td>${money(c.limit)}</td><td>${c.count}</td></tr>`).join('')}</tbody></table></div>
 <p>No merchant names, account details, transactions, pay, goals or exact dates are included. Only send categories you are comfortable sharing.</p>
 <div id="providerMessage" class="notice" role="status">Checking the connection without sending your summary…</div>
 <div class="actions coachActions"><button type="button" id="copyReview">Copy prompt for ChatGPT</button><button class="primary" id="sendReview" type="submit" disabled>Send selected totals</button></div>
 <div id="portable" hidden></div>`,async(v,form)=>{
   if(!provider||inFlight)return;
   const summary=selected();
   if(!summary.categories.length)throw Error('Choose at least one category.');
   inFlight=true;
   const errorNode=form.querySelector('.error');
   errorNode.textContent='';
   const button=form.querySelector('#sendReview');
   button.textContent='Reviewing…';
   form.querySelectorAll('input').forEach(el=>el.disabled=true);
   try{
    const response=await fetch('/api/coach',{method:'POST',redirect:'error',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-Cove-Provider':provider},body:JSON.stringify(summary),signal:AbortSignal.timeout(24000)});
    const result=await response.json();
    if(!form.isConnected||!dialog.open)return;
    if(!response.ok||typeof result.advice!=='string')throw Error(result.error||'Request failed.');
    modal('AI spending review',`<small>${summary.categories.map(c=>c.category).join(' · ')} · ${mName(month)}</small>
    <p class="aiAnswer">${esc(result.advice)}</p><small>AI can make mistakes. Verify the numbers against your charges. Your plan is unchanged.</small>
    <div class="actions">${btn('close','Done','','primary')}</div>`,null,true)
   }catch(e){
    if(!form.isConnected||!dialog.open)return;
    errorNode.textContent=(e.message?.startsWith('Vercel AI Gateway')||e.message?.startsWith('Wait a minute')?e.message:'The cloud review is unavailable right now.')+' Use Copy prompt for ChatGPT or return to the on-device coach.';
    errorNode.scrollIntoView({block:'nearest'})
   }finally{inFlight=false;button.textContent='Send selected totals';form.querySelectorAll('input').forEach(el=>el.disabled=false)}
 },true);
 const selected=()=>coachSummary(data,[...dialog.querySelectorAll('input[name=chosen]:checked')].map(el=>el.value));
 const send=$('#sendReview'),msg=$('#providerMessage'),copy=$('#copyReview'),portable=$('#portable');
 let provider=null,inFlight=false;
 copy.onclick=async()=>{
  const summary=selected();
  if(!summary.categories.length){dialog.querySelector('.error').textContent='Choose at least one category.';return}
  const prompt=portablePrompt(summary);
  try{await navigator.clipboard.writeText(prompt);copy.textContent='Copied · paste in ChatGPT'}catch{
   portable.hidden=false;portable.innerHTML=`<label>Copy this summary<textarea rows="6" readonly>${esc(prompt)}</textarea></label>`;portable.querySelector('textarea').select()
  }
 };
 dialog.querySelectorAll('input[name=chosen]').forEach(el=>el.onchange=()=>{portable.hidden=true;copy.textContent='Copy prompt for ChatGPT';dialog.querySelector('.error').textContent=''});
 try{
  const r=await fetch('/api/coach',{credentials:'same-origin',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(7000)});
  const status=await r.json();
  if(r.ok&&status.enabled&&['openai','gateway'].includes(status.provider))provider=status.provider
 }catch{}
 if(!send.isConnected)return;
 if(!provider){
  msg.textContent='AI service unavailable. Copy a prompt to review in ChatGPT, or keep using local suggestions. The site owner can configure a server key on Vercel.';
  send.hidden=true;return
 }
 msg.textContent='Send selected totals to '+(provider==='gateway'?'Vercel AI Gateway and its model provider':'OpenAI via Fiorino on Vercel')+' for one review. The provider may retain request logs. Usage may consume credits or incur API charges. '+(provider==='gateway'?'Vercel may require card verification even for free credits. ':'')+'Copying only writes to your clipboard.';
 send.disabled=false
}
