'use strict';
let bonusCase='mid',includeEstimatedBenefit=false,trial=null;

function forecastRuns(n){
 const rows=monthRows(current);
 const recordedSpend=sum(Forecast.regularExpenses(state,rows).filter(t=>expenses.includes(t.category)));
 const recordedInvestment=sum(rows.filter(t=>t.category==='Investments'));
 const hist=Forecast.history(state,current);
 const basis=hist.average>0?spending:'budget';
 const options={spending:basis,recordedSpend,recordedInvestment};
 const base=project(n,{...options,events:false});
 const regular=scenario?project(n,{...options,events:true}):base;
 const plan=trial?project(n,{...options,events:scenario,trial}):regular;
 return {plan,base,regular,hist,basis,options};
}

function trialForm(){
 modal('Try an extra expense',`<p>Enter a cost outside your usual spending. The forecast deducts it when due. This preview won’t add a transaction or change your budget.</p>
 ${num('amount','All-in cost (CAD)',trial?.amount??'','min="0.01" required')}
 <div class="fields">${field('month','First payment',trial?.month||current,'month',`min="${current}" max="${add(current,59)}" required`)}
 <label>Frequency${select('cadence',[['once','Once'],['monthly','Monthly'],['annual','Yearly']],trial?.cadence||'once','Frequency')}</label></div>
 ${submit('Preview cash impact')}`,v=>{
  const amount=Number(v.amount);
  if(!(amount>0&&amount<=9999999999)||Math.round(amount*100)/100!==amount)throw Error('Enter dollars and cents.');
  const length=Forecast.duration(current,v.month);
  if(length<1||length>60)throw Error('Choose a month within the next five years.');
  if(length>horizon)horizon=ranges.find(([n])=>n>=length)[0];
  trial={amount,month:v.month,cadence:v.cadence};
  dialog.close();render()
 })
}

function trialControls(plan){
 if(!trial)return btn('trialExpense','Try an extra expense','plus','trialStart');
 const {amount,month,cadence}=trial;
 const frequency={once:'once',monthly:'monthly',annual:'yearly'}[cadence];
 return `<div class="notice"><strong>${money(amount,true)} ${frequency} · ${mName(month,true)}</strong>
 ${cadence==='annual'?`<div>About ${money(amount/12,true)}/mo averaged over a year. The full bill comes out when due.</div>`:''}
 <div>${month>plan.at(-1).month?'Outside this period':money(sum(plan,'extra'),true)+' extra over this period'}</div>
 <div class="inline trialActions">${btn('trialExpense','Edit trial','','link')}${btn('clearTrial','Remove trial','','link')}</div></div>`
}

function forecastSummary(plan){
 const low=plan.reduce((a,b)=>a.cash<=b.cash?a:b),first=plan.find(r=>r.cash<0);
 return `<div class="cashSummary">
 <div><small>Cash change</small><b>${delta(sum(plan,'free'),true)}</b></div>
 <div><small>Lowest month-end · ${mName(low.month,true)}</small><b class="${low.cash<0?'bad':''}">${money(low.cash,true)}</b></div>
 </div>${first?`<div class="notice bad">First negative month-end in ${mName(first.month)}. You’d need ${money(-low.cash,true)} more at the start to cover the lowest balance.</div>`:''}`
}

function compareForecasts({plan,base,regular,hist,basis,options}){
 const alternatives=[['Selected plan',plan]];
 if(trial)alternatives.push(['Without trial expense',regular]);
 if(scenario&&regular.some((r,i)=>r.cash!==base[i].cash))alternatives.push(['Base pay + recurring bonus'+(trial?' (no trial)':''),base]);
 const budget=Object.values(state.budgets||{}).some(limit=>limit>0);
 if(basis==='history'||budget)alternatives.push(['10% higher regular spending',project(plan.length,{...options,events:scenario,trial,stress:true})]);
 if(basis==='history'?budget:hist.average>0){
  const other=basis==='history'?'budget':'history';
  alternatives.push([other==='budget'?'Category budgets':'Recent spending',project(plan.length,{...options,events:scenario,spending:other,trial})]);
 }
 const check=Forecast.backtest(state,current);
 const last=plan.at(-1);
 return `<section class="section"><h2>Compare cash by ${mName(last.month,true)}</h2>
 <div class="scroll"><table class="cashCompare"><thead><tr><th>Scenario</th><th>Lowest month-end</th><th>Ending cash</th><th>vs. selected</th></tr></thead>
 <tbody>${alternatives.map(([label,rows],i)=>{
   const low=Math.min(...rows.map(r=>r.cash)),end=rows.at(-1).cash;
   return `<tr><td>${label}</td><td data-label="Lowest month-end" class="${low<0?'bad':''}">${money(low,true)}</td><td data-label="Ending cash"><b>${money(end,true)}</b></td><td data-label="vs. selected">${i?delta(end-last.cash,true):'—'}</td></tr>`
 }).join('')}</tbody></table></div>
 ${alternatives.length===1?'<p>Try an extra expense to see how it changes your balance.</p>':''}
 ${!budget&&basis==='budget'?`<div class="notice bad">Your monthly spending limits total $0. Future costs are missing. ${link('Set budgets','Budgets')}</div>`:''}
 ${hist.months.length&&hist.average<=0?'<p>Recent spending is zero or negative after credits. Fiorino uses budgets instead of repeating refunds.</p>':''}
 ${hist.average>0?`<p>Recent spending averages ${money(hist.average,true)}/mo across ${hist.months.map(m=>mName(m,true)).join(', ')}. Missing accounts or partial months can understate costs.</p>`:''}
 ${check.rows.length?`<details><summary>How close was the spending estimate? · ${money(check.error,true)} average miss</summary>
 <p>For ${check.rows.length} eligible month${check.rows.length===1?'':'s'} in the last six, Fiorino estimated spending from records in the preceding three calendar months. The average counts both overestimates and underestimates as positive. This checks spending before gym credits and trial costs. It can’t verify income or bank balances.</p>
 <div class="scroll"><table class="cashCompare"><thead><tr><th>Month</th><th>Estimate</th><th>Recorded</th><th>Over / under estimate</th></tr></thead>
 <tbody>${check.rows.map(r=>`<tr><td>${mName(r.month,true)}</td><td data-label="Estimate">${money(r.estimate,true)}</td><td data-label="Recorded">${money(r.actual,true)}</td><td data-label="Over / under">${delta(r.actual-r.estimate,true)}</td></tr>`).join('')}</tbody></table></div></details>`:
 '<p>To check past estimates, Fiorino needs a finished month with expenses in the last six months and a positive spending average in the preceding three.</p>'}
 </section>`
}
const isRange=e=>e.type==='bonus'&&e.high>e.amount;
const changeTypes={raise:'Raise',promotion:'Promotion',bonus:'One-time bonus',benefit:'Gym benefit'};
function changeSummary(e){
 let label=changeTypes[e.type], value=money(e.amount), info=mName(e.month);
 if(e.type==='raise')value=e.amount+'%';
 if(e.type==='bonus'){
  value+=isRange(e)?'–'+money(e.high):'';
  info+=' · gross';
 }
 if(e.type==='benefit'){
  label=e.confirmed?'Gym benefit':'Estimated gym benefit';
  info+=' · up to '+money(e.monthly,true)+'/mo';
 }
 return `<span class="grow"><strong>${label}</strong><small>${info}</small></span><b>${value}</b>`
}
function eventList(){
 return `<section><div class="row"><h2>Pay & benefits</h2>${btn('event','Add','plus','link')}</div>
 ${[...state.events].sort((a,b)=>a.month.localeCompare(b.month)).map(e=>btn('event',changeSummary(e)+ic('right',16),'','row plain entry planning',e.id)).join('')||empty('Model a raise, promotion, bonus or gym reimbursement.')}
 <p>Raises compound. A promotion sets a new annual salary. One-time bonuses apply only in the selected month. Confirm gym eligibility before counting a reimbursement.</p>
 ${overlapNotice(state.events)}</section>`
}
function amountFields(type,old={}){
 const required='min="0.01" required';
 if(type==='benefit')return `<div class="fields">${num('amount','Benefit remaining (CAD)',old.amount??'',required)}${num('monthly','Monthly gym cost (CAD)',old.monthly??'',required)}</div>
 <label class="check"><input type="checkbox" name="confirmed" ${old.confirmed?'checked':''}>I confirmed coverage for this gym</label>
 <p>Include gym dues in your Health budget. Fiorino models up to 12 months of credits from the start month, capped by your monthly gym cost, health spending and remaining allowance. Update the remaining amount after each reimbursement. Verify the actual deadline with your provider.</p>`;
 if(type==='bonus')return `<div class="fields">${num('amount','Gross bonus or low end',old.amount??'',required)}${num('high','High end (optional)',old.high??'','min="0.01"')}</div><p>Leave the high end blank for a fixed amount. Try the range in Forecast. Your current take-home assumption is ${state.bonusRate}%.</p>`;
 return num('amount',type==='raise'?'Increase (%)':'New salary (CAD)',old.amount??'',required)
}
function checkEvent(e){
 if(!Object.hasOwn(changeTypes,e.type)||typeof e.type!=='string'||typeof e.month!=='string'||!/^(19|20|21)\d\d-(0[1-9]|1[0-2])$/.test(e.month))throw Error('Check the change type and date.');
 const valid=v=>Number.isFinite(v)&&v>0&&v<1e12;
 if(!valid(e.amount))throw Error('Enter a positive amount.');
 if(e.type==='raise'&&e.amount>1000)throw Error('Enter the percentage increase, for example 5.');
 if(e.type==='bonus'&&e.high!==undefined&&(!valid(e.high)||e.high<=e.amount))throw Error('The high end must exceed the starting bonus.');
 if(e.type==='benefit'&&(!valid(e.monthly)||typeof e.confirmed!=='boolean'))throw Error('Check your gym cost and confirmation status.');
}
function newEvents(data){
 if(!Array.isArray(data?.events)||data.events.length>200)throw Error('Choose a Fiorino plan with pay or benefit changes.');
 const result=[],seen=new Set(state.events.map(e=>e.type+e.month));
 for(const e of data.events){
  checkEvent(e);
  const key=e.type+e.month;
  if(seen.has(key))continue;
  seen.add(key);
  const next={type:e.type,month:e.month,amount:e.amount,id:uid()};
  if(isRange(e))next.high=e.high;
  if(e.type==='benefit')Object.assign(next,{monthly:e.monthly,confirmed:false});
  result.push(next);
 }
 return result
}
function importUpdates(){
 if(demo)return;
 modal('Import updates',`<p>Choose a Fiorino update file or an unencrypted plan. Only new pay changes and benefits will be added. Any type already on your timeline for that month is skipped. Your transactions, goals and other settings stay intact.</p>
 <label>Update file<input type="file" name="file" accept=".json" required></label>${submit('Review updates')}`,async v=>{
  if(v.file.size>20000000)throw Error('Choose a file under 20 MB.');
  let data;try{data=JSON.parse(await v.file.text())}catch{throw Error('Choose a valid Fiorino plan file.')}
  const changes=newEvents(data);
  if(!changes.length)throw Error('No new changes to add. Check your timeline under Income.');
  modal('Review updates',`${changes.map(e=>`<div class="row entry planning">${changeSummary(e)}</div>`).join('')}
  ${overlapNotice(changes)}<p>${data.events.length-changes.length} skipped. New benefits stay unconfirmed until you verify eligibility.</p>${submit('Add to plan',btn('close','Cancel'))}`,()=>{
   state.events.push(...changes);horizon=24;page='Income';save('Added to your timeline')
  })
 })
}
function overlapNotice(changes){
 if(!state.bonus||!changes.some(e=>e.type==='bonus'&&+e.month.slice(-2)===state.bonusMonth))return '';
 return `<div class="notice">Your recurring bonus of ${money(state.bonus)} also falls in a one-time bonus month. Both amounts count. Check Edit income if they refer to the same payment.</div>`
}
function scenarioTools(plan){
 const ranges=state.events.filter(e=>isRange(e)&&e.month>=current);
 const estimates=state.events.some(e=>e.type==='benefit'&&!e.confirmed&&add(e.month,11)>=current);
 return `<label class="check"><input type="checkbox" id="scenario" ${scenario?'checked':''}>Include pay changes & benefits</label>
 ${scenario?overlapNotice(state.events):''}${scenario&&ranges.length?`<label>One-time bonus ranges${select('bonusCase',[['none','Exclude estimated bonuses'],['low','Low end'],['mid','Midpoint'],['high','High end']],bonusCase,'One-time bonus ranges')}</label>`:''}
 ${scenario&&estimates?`<label class="check"><input type="checkbox" id="estimate" ${includeEstimatedBenefit?'checked':''}>Try unconfirmed gym benefits</label>`:''}
 ${scenario&&plan.some(x=>x.benefit)?`<small class="benefitNote">${money(sum(plan,'benefit'),true)} in projected gym credits over this period.</small>`:''}`
}
function timeline(plan){
 const end=plan.at(-1).month;
 const upcoming=state.events.filter(e=>e.month>=current||e.type==='benefit'&&add(e.month,11)>=current).sort((a,b)=>a.month.localeCompare(b.month));
 if(!upcoming.length)return '';
 return `<section class="section"><div class="row"><h2>Upcoming changes</h2>${link('Manage','Income')}</div>
 ${upcoming.map(e=>{
   let detail='';
   if(e.type==='bonus'){
    const kept=x=>money(x*state.bonusRate/100,true);
    detail=`${kept(e.amount)}${isRange(e)?'–'+kept(e.high):''} estimated take-home at ${state.bonusRate}%`;
    if(isRange(e)&&scenario&&e.month<=end){
     const gross={none:0,low:e.amount,mid:(e.amount+e.high)/2,high:e.high}[bonusCase];
     detail+=' · '+money(gross)+' gross in this scenario'
    }
   }
   if(e.type==='benefit')detail=e.confirmed?'Confirmed coverage · Update the balance after claims':includeEstimatedBenefit&&scenario?'Preview only · Check eligibility and keep your receipts':'Excluded until confirmed · Check eligibility and keep your receipts';
   if(e.month>end)detail+=(detail?' · ':'')+'Outside the selected period';
   else if(!scenario)detail+=(detail?' · ':'')+'Excluded from this scenario';
   return btn('event',`<span class="grow"><span class="row planning">${changeSummary(e)}</span>${detail?`<small class="eventNote">${detail}</small>`:''}</span>${ic('right',16)}`,'','plain row entry',e.id)
 }).join('')}</section>`
}
