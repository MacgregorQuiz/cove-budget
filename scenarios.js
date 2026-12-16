'use strict';
let bonusCase='mid',includeEstimatedBenefit=false;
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
 <p>Include gym dues in your Health budget. Cove models up to 12 months of credits from the start month, capped by your monthly gym cost, health spending and remaining allowance. Update the remaining amount after each reimbursement. Verify the actual deadline with your provider.</p>`;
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
 if(!Array.isArray(data?.events)||data.events.length>200)throw Error('Choose a Cove plan with pay or benefit changes.');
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
 modal('Import updates',`<p>Choose a Cove update file or an unencrypted plan. Only new pay changes and benefits will be added. Any type already on your timeline for that month is skipped. Your transactions, goals and other settings stay intact.</p>
 <label>Update file<input type="file" name="file" accept=".json" required></label>${submit('Review updates')}`,async v=>{
  if(v.file.size>20000000)throw Error('Choose a file under 20 MB.');
  let data;try{data=JSON.parse(await v.file.text())}catch{throw Error('Choose a valid Cove plan file.')}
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
