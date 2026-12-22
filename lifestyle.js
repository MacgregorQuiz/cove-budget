// Compare adjacent completed calendar months. Pay inputs must be supplied explicitly.
(() => {
 'use strict';
 const flex = new Set(['Dining','Social','Shopping','Entertainment']);
 const excluded = new Set(['Transfers','Income','Investments']);
 const isMonth = s => typeof s === 'string' && /^(19|20|21)\d\d-(0[1-9]|1[0-2])$/.test(s);
 const windows = [1,3,6,12];
 const blank = () => ({month:'',window:3,before:null,after:null});
 const cents = n => Math.round(n*100);
 const cad = n => n/100 || 0;
 const addMonth = (m,n) => globalThis.Forecast.monthAdd(m,n);
 const changes = events => events.filter(e => ['raise','promotion'].includes(e.type) && isMonth(e.month))
  .sort((a,b)=>b.month.localeCompare(a.month));

 function validate(value){
  if(value===undefined)return blank();
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Check the lifestyle comparison.');
  const {month,window,before,after}=value;
  if((month!==''&&!isMonth(month))||!windows.includes(window))throw Error('Check the change month and comparison length.');
  if(before===null&&after===null)return {month,window,before,after};
  if(!isMonth(month)||![before,after].every(v=>Number.isFinite(v)&&v>=0&&v<1e10))
   throw Error('Enter both monthly take-home amounts or leave both blank.');
  return {month,window,before:cad(cents(before)),after:cad(cents(after))};
 }

 function analyse(transactions,settings,currentMonth,events=[]){
  const config=validate(settings), buckets=new Map();
  for(const t of transactions){
   const m=t.date?.slice(0,7);
   if(!isMonth(m)||m>=currentMonth||excluded.has(t.category)||!Number.isFinite(t.amount)||!cents(t.amount))continue;
   if(!buckets.has(m))buckets.set(m,[]);
   buckets.get(m).push(t);
  }
  const latest=[...buckets.keys()].sort().at(-1);
  const event=changes(events).find(e=>e.month<currentMonth);
  let pivot=config.month||event?.month||'';
  const mode=config.month?'manual':event?'timeline':'recent';
  // With no pay change, split the most recent consecutive spending months in half.
  if(!pivot&&latest){
   let run=1;
   while(run<2*config.window&&buckets.has(addMonth(latest,-run)))run++;
   pivot=addMonth(latest,1-Math.max(1,Math.floor(run/2)));
  }
  const before=[],after=[];
  if(pivot){
   for(let i=0;i<config.window;i++){
    const prev=addMonth(pivot,-1-i), next=addMonth(pivot,i);
    if(!buckets.has(prev)||!buckets.has(next))break;
    before.unshift(prev);
    after.push(next);
   }
  }
  const count=before.length;
  const gain=config.before===null?null:cents(config.after)-cents(config.before);
  const base={mode,pivot,count,before,after,window:config.window,payChange:gain===null?null:cad(gain)};
  if(!count)return base;
  const accountKeys=new Set(), cats=new Set();
  const summarize=months=>{
   const rows=[],byCategory=new Map();
   let spend=0,flexible=0;
   for(const m of months){
    const accounts=new Set();
    for(const t of buckets.get(m)){
     const amount=cents(t.amount);
     rows.push(t);accounts.add(t.account);cats.add(t.category);
     spend+=amount;
     if(flex.has(t.category))flexible+=amount;
     byCategory.set(t.category,(byCategory.get(t.category)||0)+amount);
    }
    accountKeys.add(JSON.stringify([...accounts].sort()));
   }
   return {rows,byCategory,spend:Math.round(spend/count),flexible:Math.round(flexible/count)};
  };
  const old=summarize(before), recent=summarize(after);
  function metric(a,b){return {before:cad(a),after:cad(b),change:cad(b-a)}}
  const drivers=[...cats].map(category=>({category,...metric(
   Math.round((old.byCategory.get(category)||0)/count),Math.round((recent.byCategory.get(category)||0)/count))
  })).sort((a,b)=>Math.abs(b.change)-Math.abs(a.change)||a.category.localeCompare(b.category));
  const delta=recent.spend-old.spend;
  return {...base,coverageVaries:accountKeys.size>1,drivers,oldRows:old.rows,newRows:recent.rows,
   spend:metric(old.spend,recent.spend), flexible:metric(old.flexible,recent.flexible),
   remainingChange:gain===null?null:cad(gain-delta),
   spentPct:gain>0?Math.round(1000*delta/gain)/10:null,
   retainedPct:gain>0?(1000-Math.round(1000*delta/gain))/10:null};
 }

 const report=()=>analyse(state.transactions,state.lifestyle,current,state.events);
 const range=months=>months.length===1?mName(months[0],true):mName(months[0],true)+' – '+mName(months.at(-1),true);
 const flow=v=>v>0?'bad':v<0?'good':'';
 function metricCard(title,t){
  return `<div class="life-metric"><small>${title}</small><b class="${flow(t.change)}">${delta(t.change,true)}</b>
   <small>${money(t.before,true)} → ${money(t.after,true)}</small></div>`
 }
 function payPanel(r){
  if(r.payChange===null)return `<div class="life-gain">
   <strong>How much of a raise stayed with you?</strong>
   <p>Enter your regular take-home pay before and after the change to see how much room you gained each month.</p>
   ${btn('lifestyleEdit','Compare take-home pay','Income','link')}</div>`;
  const pay=state.lifestyle;
  const head=`<small>Monthly take-home change</small><b>${delta(r.payChange,true)}</b><small>${money(pay.before,true)} → ${money(pay.after,true)}</small>`;
  if(!r.count)return `<div class="life-gain">${head}</div>`;
  const room=`<strong>${delta(r.remainingChange,true)} per month after spending</strong>`;
  if(r.payChange<=0)return `<div class="life-gain">${head}<p>${room}</p><small>Retention percentages require an increase in regular pay.</small></div>`;
  const percent=Math.max(0,Math.min(100,r.retainedPct));
  const extra=r.spend.change<0?'Spending fell, leaving more than the raise itself.':r.remainingChange<0?'Spending grew by more than the pay increase.':'';
  return `<div class="life-gain">${head}<div class="life-split" aria-hidden="true"><i style="width:${percent}%"></i></div>
   <div class="life-key"><span>${r.retainedPct}% retained</span><span>${r.spentPct}% spent</span></div>
   <p>${room}</p><small>${extra} Retained means extra pay less the change in expenses. Actual savings depend on other cash flows.</small></div>`
 }

 function driverPanel(r){
  const largest=Math.max(0,...r.drivers.map(d=>Math.abs(d.change)));
  if(!largest)return '<p>Average spending was unchanged in every recorded category.</p>';
  const rows=r.drivers.filter(d=>d.change).map(d=>{
   const pct=Math.abs(d.change)/largest*50;
   return btn('lifestyleRows',`<strong>${esc(d.category)}</strong>
    <span class="life-track" aria-hidden="true"><i style="width:${pct}%;${d.change<0?'right:50%':'left:50%'}"></i></span>
    <b>${delta(d.change,true)} ${ic('right',14)}</b>`,'','plain life-driver '+flow(d.change),d.category)
  });
  return `<div class="life-drivers"><strong>What moved your monthly average</strong><small>Less to the left, more to the right. Select a category to review charges.</small>
   ${rows.slice(0,5).join('')}${rows.length>5?`<details><summary>${rows.length-5} more categories</summary>${rows.slice(5).join('')}</details>`:''}</div>`
 }

 function view(){
  const r=report();
  const since=r.mode==='recent'?'Recent spending comparison. Select a raise or promotion to anchor this report.':
   `${r.mode==='timeline'?'Pay change from Income':'First month at new pay'} · ${mName(r.pivot)}`;
  const note=`<small class="life-note">This comparison uses its own dates. It excludes the current month, deposits, transfers and investments. Refunds reduce spending. Incomplete records and one-off costs can distort the result.</small>`;
  let body;
  if(!r.count){
   const why=r.pivot&&r.pivot>=current?`The first month at the new rate ends in ${mName(r.pivot)}.${r.payChange>0?' With unchanged spending, the additional pay would leave '+money(r.payChange,true)+' more per month.':''}`:
    r.pivot?`Spending records are needed in both ${mName(addMonth(r.pivot,-1))} and ${mName(r.pivot)}.`:'This chart needs at least two consecutive completed months with expense records.';
   body=`${r.payChange!==null?payPanel(r):''}<p>${why} The comparison will appear when both months have ended and expenses are recorded.</p>`;
  }else{
   body=`<div class="life-dates"><strong>${range(r.before)}</strong> ${ic('arrow',15)} <strong>${range(r.after)}</strong> <small>${r.count} of ${r.window} months on each side</small></div>
   ${r.coverageVaries?'<div class="notice">Different accounts contributed expenses across these months. Check coverage before interpreting the change.</div>':''}
   <div class="life-grid"><div><div class="life-stats">${metricCard('Monthly spending',r.spend)}${metricCard('Flexible spending',r.flexible)}</div>
    <small>Flexible spending includes shopping, social, dining and entertainment.</small>${driverPanel(r)}</div>${payPanel(r)}</div>`;
  }
  return `<section id="lifestyle" class="section"><div class="row life-head"><h2>Lifestyle inflation</h2>
   ${btn('lifestyleEdit','Set comparison','edit','link')}</div><p>${since}</p>${body}${note}</section>`
 }

 function edit(){
  const config=validate(state.lifestyle), r=report(), events=changes(state.events);
  const choices=events.map(e=>[e.month,(e.type==='raise'?'Raise':'Promotion')+' · '+mName(e.month,true)]);
  const date=config.month||r.pivot||events[0]?.month||current;
  modal('Compare pay and spending',`<p>Choose the first full month at your new pay. Fiorino uses the same number of consecutive completed months on either side, stopping at any gap.</p>
   ${choices.length?`<label>Use a change from Income${select('lifeEvent',[['','Choose a date below'],...choices],'','Use a change from Income')}</label>`:''}
   <div class="fields">${field('month','First month at new pay',date,'month','min="1900-01" max="2199-12" required')}
    <label>Months on each side${select('window',windows.map(n=>[n,'Up to '+n]),config.window,'Months on each side')}</label></div>
   <p>Enter your usual monthly pay after deductions. For biweekly pay, multiply a regular net cheque by 26 and divide by 12. Leave out bonuses, reimbursements and other deposits. Leave both amounts blank to compare spending alone.</p>
   <div class="fields">${num('before','Previous net pay per month',config.before??'','min="0"')}${num('after','New net pay per month',config.after??'','min="0"')}</div>
   ${submit('Save comparison',config.month?btn('lifestyleReset','Reset','','link'):'')}`,v=>{
    state.lifestyle=validate({month:v.month,window:+v.window,before:v.before===''?null:+v.before,after:v.after===''?null:+v.after});
    save('Lifestyle comparison saved');
   });
  if(choices.length){
   const event=dialog.querySelector('#lifeEvent'), monthInput=dialog.querySelector('input[name=month]');
   event.onchange=()=>{if(event.value)monthInput.value=event.value};
   monthInput.onchange=()=>{event.value=''};
  }
 }

 function act(action,value){
  if(action==='lifestyleEdit')return edit();
  if(action==='lifestyleReset')return modal('Reset this comparison?',`<p>Clear only the saved comparison date and take-home amounts. Your income plan and expenses stay unchanged.</p>${submit('Reset comparison',btn('close','Cancel'))}`,()=>{
   state.lifestyle=blank();save('Comparison reset');
  });
  if(action==='lifestyleRows'){
   const r=report(),d=r.drivers?.find(x=>x.category===value);
   if(!d)return;
   const group=(months,rows,avg)=>`<h3>${range(months)} · ${money(avg,true)}/mo</h3>${table(rows.filter(t=>t.category===value))}`;
   modal(value+' · lifestyle change',`<p>${delta(d.change,true)} per month, net of refunds.</p>
    ${group(r.after,r.newRows,d.after)}${group(r.before,r.oldRows,d.before)}`,null,true);
  }
 }
 globalThis.Lifestyle={blank,validate,analyse,view,act};
})();

