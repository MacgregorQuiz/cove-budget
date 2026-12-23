// Home chart. The selected month is always the headline, regardless of chart zoom.
(() => {
 'use strict';
 const modeKey='cove-overview-day-mode';
 let zoom=1, usePlan=true, dayMode='running';
 try{if(globalThis.localStorage?.getItem(modeKey)==='daily')dayMode='daily'}catch{}
 const dailyNet=()=>zoom===1&&dayMode==='daily';
 // Accumulate cents for both the headline and the category stacks. A missing
 // month is distinct from one with records but no net spend before the cutoff.
 const series=(transactions,m,date,span)=>{
  const cut=Checkin.coverage(transactions,m,date).day;
  const buckets=new Map(),start=add(m,span===1?-3:1-span);
  for(const t of transactions){
   const k=t.date.slice(0,7);
   if(!expenses.includes(t.category)||k<start||k>m||t.date>date)continue;
   if(!buckets.has(k))buckets.set(k,new Map());
   const monthRows=buckets.get(k);
   if(!monthRows.has(t.category))monthRows.set(t.category,Array(32).fill(0));
   monthRows.get(t.category)[Number(t.date.slice(-2))]+=Math.round(t.amount*100);
  }
  for(const rows of buckets.values())for(const days of rows.values()){
   for(let d=1;d<=31;d++)days[d]+=days[d-1];
  }
  const prior=[...buckets.keys()].filter(k=>k!==m);
  const net=(k,d)=>Array.from(buckets.get(k).values()).reduce((sum,days)=>sum+days[d],0);
  const mean=d=>prior.length?Math.round(prior.reduce((sum,k)=>sum+net(k,d),0)/prior.length)/100:null;
  function point(key,k,d,average){
   const values=buckets.get(k);
   // Keep both views in cents. A credit can completely cancel a category,
   // so take differences before dropping categories with a zero balance.
   const parts=[],dayParts=[];
   for(const name of expenses){
    const days=values?.get(name);
    if(!days)continue;
    if(days[d])parts.push({name,cents:days[d]});
    if(span===1&&d){
     const cents=days[d]-days[d-1];
     if(cents)dayParts.push({name,cents});
    }
   }
   return {key,amount:values?net(k,d)/100:null,parts,dayParts,average,count:prior.length,
    housing:values?.get('Housing')?.[d]??null};
  }
  if(span!==1){
   // Only the headline comparison needs a matching cutoff. The bars show
   // every posted expense in each month, including later rent payments.
   const normal=mean(cut);
   return Array.from({length:span},(_,i)=>{
    const key=add(m,i-span+1);
    return point(key,key,31,normal);
   })
  }
  const size=Math.min(cut,new Date(Date.UTC(+m.slice(0,4),+m.slice(5),0)).getUTCDate());
  return Array.from({length:size+1},(_,i)=>point(
   i?m+'-'+String(i).padStart(2,'0'):'',m,i,mean(i===size&&m<date.slice(0,7)?31:i)
  ))
 };
 // A plan comparison is a view only. Replace the entire Housing component
 // once, preserving the recorded total and even a recorded zero for inspection.
 function comparison(points,housingCents,daily,mode='running'){
  const weights=new Map();
  const bars=points.map(p=>{
   const planned=!daily&&housingCents>0&&p.amount!==null;
   const recorded=daily&&mode==='daily'?p.dayParts:p.parts;
   const parts=planned?[{name:'Housing',cents:housingCents},...p.parts.filter(v=>v.name!=='Housing')]:recorded.slice();
   const total=p.amount===null?null:parts.reduce((n,v)=>n+v.cents,0)/100;
   // Use the same peak balances for both daily views so the stack order
   // stays fixed when switching. Monthly comparisons use the displayed bars.
   for(const {name,cents} of daily?p.parts:parts){
    const prev=weights.get(name)||0;
    weights.set(name,daily?Math.max(prev,cents):prev+cents);
   }
   return {...p,parts,planned,total};
  });
  const categories=expenses.filter(name=>weights.has(name)).sort((a,b)=>
   Number(b==='Housing')-Number(a==='Housing')||weights.get(b)-weights.get(a));
  const ranks=new Map(categories.map((name,i)=>[name,i]));
  for(const p of bars)p.parts.sort((a,b)=>ranks.get(a.name)-ranks.get(b.name));
  return {points:bars,categories};
 }
 const housingPlan=()=>Math.round((state.budgets.Housing||0)*100);
 function chartData(cov=CheckView.cover()){
  const data=comparison(series(state.transactions,month,today,zoom).filter(p=>p.key),
    usePlan?housingPlan():0,zoom===1,dayMode);
  if(!hidden&&cov.previous&&!data.points.some(p=>p.amount!==null)){
   // Keep the selected month and its empty headline. Never show planned rent
   // as recorded activity in the fallback.
   return {...comparison(series(state.transactions,cov.previous,today,3),0,false),previewMonth:cov.previous};
  }
  return data;
 }
 const caption=(key,long=false)=>key.length===7?mName(key,!long):new Date(key+'T12:00').toLocaleString('en-US',{month:'short',day:'numeric'});
 const dot=name=>'<i aria-hidden="true" style="background:'+color[name]+'"></i>';
 const label=(name,planned)=>name==='Housing'&&planned?'Housing · plan':name;
 const breakdown=(parts,planned=false)=>parts.map(({name,cents})=>
  '<span class="stackAmount" data-name="'+name+'">'+dot(name)+label(name,planned)+'<b>'+money(cents/100,true)+'</b></span>'
 ).join('');
 const housingNote=p=>p.planned&&p.housing!==p.parts[0].cents?
  '<small class="rentNote">Recorded housing <b>'+(p.housing===null?'No entry':money(p.housing/100,true))+'</b></small>':'';
 // Within a single period, rank that period's values. Bar positions stay
 // fixed across the entire range for visual comparison.
 const ranked=parts=>parts.slice().sort((a,b)=>
  Number(b.name==='Housing')-Number(a.name==='Housing')||b.cents-a.cents);
 function preview(p){
  if(!p.parts.length)return '';
  const list=ranked(p.parts),shown=list.slice(0,3),rest=list.slice(3);
  const extra=rest.length?`<span class="stackAmount stackMore">${rest.length} more<b>${money(rest.reduce((sum,v)=>sum+v.cents,0)/100,true)}</b></span>`:'';
  return breakdown(shown,p.planned)+extra;
 }
 const axisLabel=new Intl.NumberFormat('en-CA',{style:'currency',currency:'CAD',notation:'compact',maximumFractionDigits:2});
 function bars({points,categories,previewMonth}){
  const totals=points.map(p=>p.parts.reduce((s,v)=>{
   s[v.cents>0?'up':'down']+=Math.abs(v.cents);return s;
  },{up:0,down:0}));
  const pace=zoom===1&&!previewMonth&&!dailyNet()&&points.length>1&&points.every(p=>p.average!==null)?points.map(p=>Math.round(p.average*100)):null;
  const up=Math.max(...totals.map(t=>t.up),...pace||[]),down=Math.max(...totals.map(t=>t.down));
  const rough=Math.max(1,(up+down||100)/4);
  const unit=10**Math.floor(Math.log10(rough));
  const step=[1,1.25,1.5,2,2.5,3,4,5,6,7.5,8,10].map(x=>Math.ceil(x*unit)).find(x=>x>=rough);
  const high=up||down?Math.ceil(up/step)*step:100;
  const low=down;
  const pct=cents=>100*cents/(high+low);
  const index=i=>100*(i+.5)/points.length;
  const ticks=[];
  for(let v=high;v>=-low;v-=step){
   ticks.push(`<div aria-hidden="true" class="stackGrid${v?'':' stackZero'}" style="bottom:${pct(v+low)}%"><small>${axisLabel.format(v/100)}</small></div>`);
  }
  function stack(p,positive,total){
   if(!total)return '';
   let offset=0;
   const segments=p.parts.filter(s=>(s.cents>0)===positive).map(({name,cents})=>{
    const start=offset;
    offset+=Math.abs(cents);
    return `<i data-slice="${name}" style="${positive?'bottom':'top'}:${100*start/total}%;height:${100*Math.abs(cents)/total}%;background:${color[name]}"></i>`
   }).join('');
   return `<span aria-hidden="true" class="stackSide ${positive?'stackUp':'stackDown'}" style="height:${pct(total)}%;bottom:${pct(positive?low:low-total)}%">${segments}</span>`;
  }
  const columns=points.map((p,i)=>{
   const title=caption(p.key,true),amount=p.amount===null?'No records':money(p.total,true);
   const recorded=p.planned?'Recorded total '+money(p.amount,true):'';
   const description=[title,amount,...p.parts.map(v=>label(v.name,p.planned)+' '+money(v.cents/100,true)),recorded].filter(Boolean).join(' · ');
   return `<button type="button" data-act="homePoint" data-val="${p.key}" class="plain stackHit" aria-haspopup="dialog" aria-label="${esc(description)}" style="left:${100*i/points.length}%;width:${100/points.length}%">
    ${stack(p,true,totals[i].up)}${stack(p,false,totals[i].down)}
    ${p.amount===null?`<i class="stackGap" style="bottom:${pct(low)}%"></i>`:''}
   </button><div class="stackTip ${index(i)<=50?'tipRight':'tipLeft'}" aria-hidden="true">
    <div class="stackPeriod">${title}${p.planned?'<span>Plan</span>':''}</div><strong>${amount}</strong>
    <div class="stackShort">${preview(p)}</div>
    <div class="stackFocus">${breakdown(p.parts,p.planned)}</div>
    ${housingNote(p)}
   </div>`
  }).join('');
  const marks=Math.min(points.length,zoom===6?6:zoom>12?4:5);
  const labels=Array.from({length:marks},(_,j)=>{
   const i=marks===1?0:Math.round(j*(points.length-1)/(marks-1)),key=points[i].key;
   const priorYear=key.slice(0,4)!==month.slice(0,4);
   const showYear=zoom>12||(priorYear&&(zoom!==6||i===0));
   const title=zoom===1&&!previewMonth?caption(key):caption(key).slice(0,3)+(showYear?' ’'+key.slice(2,4):'');
   return `<small style="left:${index(i)}%">${title}</small>`
  }).join('');
  const description=previewMonth||zoom!==1?'Monthly spending':dailyNet()?'Daily net spend':'Running total by day';
  return `<div class="homePlot stackPlot" role="group" aria-label="${description} by category">
   ${ticks.join('')}${columns}${pace?`<svg class="paceLine" aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">${`<path pathLength="1" d="${pace.map((v,i)=>`${i?'L':'M'}${index(i).toFixed(2)} ${(100-pct(v+low)).toFixed(2)}`).join('')}"/>`.repeat(2)}</svg>`:''}
  </div>
  <div class="stackDates" aria-hidden="true">${labels}</div>
  <div class="stackKey" role="group" aria-label="Explore categories">${pace?'<span class="paceKey"><i></i>Your usual pace</span>':''}
   ${categories.map(name=>btn('detail',dot(name)+label(name,!previewMonth&&zoom!==1&&usePlan&&housingPlan()>0),'','plain',name)).join('')}
  </div>`;
 }
 // Pointer input can inspect even a small category. Keyboard and touch
 // users can open the complete breakdown from the same button.
 document.addEventListener('pointerover',e=>{
  const slice=e.target;
  if(e.pointerType==='touch'||!slice.matches?.('.stackHit [data-slice]'))return;
  const tip=slice.closest('.stackHit').nextElementSibling;
  for(const row of tip.querySelectorAll('.stackFocus [data-name]')){
   row.classList.toggle('inspect',row.dataset.name===slice.dataset.slice);
  }
 });
 function chartControls(){
  if(zoom===1)return `<div class="chartChoice dayChoice" role="group" aria-label="Spending by day">
   <button type="button" data-act="homeMode" data-val="running" aria-pressed="${dayMode==='running'}">Running total</button>
   <button type="button" data-act="homeMode" data-val="daily" aria-pressed="${dayMode==='daily'}">Daily net spend</button>
  </div>`;
  return '<span>Monthly comparison</span>'+housingSwitch();
 }
 function housingSwitch(){
  const cents=housingPlan();
  if(!cents)return '';
  const value=money(cents/100,cents%100!==0);
  return `<div class="housingChoice" role="group" aria-label="Housing in monthly bars">
   <span>Housing</span><div class="chartChoice">
    <button type="button" data-act="homeHousing" data-val="plan" aria-pressed="${usePlan}">Plan ${value}</button>
    <button type="button" data-act="homeHousing" data-val="recorded" aria-pressed="${!usePlan}">Recorded</button>
   </div>
  </div>`;
 }
 function stackedChart(){
  const cov=CheckView.cover();
  const data=chartData(cov),{points,previewMonth}=data;
  const last=previewMonth?{amount:null}:points.at(-1),known=points.some(p=>p.amount!==null);
  const subtitle=month===current?'through day '+cov.day:'full months';
  const diff=last.amount!==null&&last.average!==null?Math.round((last.amount-last.average)*100)/100:null;
  return `<section class="spendingHero">
   <div class="row plotTop"><div class="inline"><h2>${zoom>1?'Recorded spending':'Spending'}</h2>${iconBtn('hide',hidden?'hide':'eye','Toggle chart amounts')}</div>${btn('detail','Explore'+ic('arrow',15),'','link')}</div>
   <div class="homeNumber">${hidden?'••••••':last.amount===null?'—':money(last.amount,true)}</div>
   <div class="homeDelta">${hidden?mName(month):last.amount===null?'No expense records for this month':month>current?'No expenses recorded yet':diff===null?'No prior comparison available':`<b class="${diff>0?'higher':diff<0&&!cov.partial?'lower':''}">${delta(diff,true)}${last.average>0?' ('+Math.abs(100*diff/last.average).toFixed(1)+'%)':''}</b> vs. ${money(last.average,true)} avg. · ${subtitle}`}</div>
   ${known&&!hidden?`<div class="stackDesc">${previewMonth?`<span>Recorded history · 3 months to ${mName(previewMonth,true)}</span>`:chartControls()}${iconBtn('homeExplain','info','How the chart works')}</div>${bars(data)}`:`<div class="homeBlank">${hidden?'Chart hidden '+btn('hide','Show amounts','eye'):btn('import','Import a statement to begin','upload')}</div>`}
   <div class="homeRanges"><div class="rangeCaps" role="group" aria-label="Chart period">${[[1,'1M'],[3,'3M'],[6,'6M'],[12,'1Y'],[36,'3Y']].map(([n,l])=>`<button type="button" data-act="homeRange" data-val="${n}" aria-pressed="${!previewMonth&&zoom===n}">${l}</button>`).join('')}</div>${!hidden&&(month===current||previewMonth)&&cov.previous?btn('goto','Review '+mName(cov.previous,true)+ic('arrow',14),'','link',cov.previous):''}</div>
   ${hidden?'':`<div class="chartLinks">${link('Monthly insights','Insights')}${link('Cash forecast','Forecast')}${btn('nav','Plan spending','Planning','link','Planning')}</div>`}
  </section>`
 }
 function monthCard(t){
  const balance=t.available;
  const noPay=month<current&&t.planned;
  const values=[[t.planned?'Planned income':'Recorded income',t.income,'Income'],[month>current?'Forecast spending':t.regular===t.spend?'Expenses':'Expenses outside funds',t.regular,month>current?'Forecast':'Budgets'],[month<current?'Invested':'Goals & investments',t.saved,'Goals']];
  if(t.funds)values.push(['Annual funds',t.funds,'Planning']);
  return `<section class="monthSheet"><div class="row"><h2>${mName(month)}</h2>${iconBtn('math','info','How this is calculated')}</div>
   <div class="monthSum"><small>${noPay?'Recorded spending':balance<0?'Estimated shortfall':'Estimated income left after goals'}</small><strong>${hidden?'••••':money(noPay?t.spend:Math.abs(balance),true)}</strong></div>
   ${values.map(([l,v,k])=>btn('nav',`<span class="grow">${l}</span><b>${hidden?'••••':noPay&&k==='Income'?'—':money(v,true)}</b>${ic('right',13)}`,'','plain monthValue',k)).join('')}
   ${link('Review budgets','Budgets')}</section>`
 }
 function view(){
  const t=totals(month);
  return Desk.layout(t,stackedChart,monthCard)
 }
 function monthDetails(p){
  const amount=p.total===null?'No expense records':money(p.total,true);
  const rows=ranked(p.parts).map(({name,cents})=>btn('homeCategory',
   dot(name)+'<span>'+label(name,p.planned)+'</span><b>'+money(cents/100,true)+'</b>'+ic('right',14),
   '','plain stackRow',p.key+'|'+name)).join('');
  modal(mName(p.key),`<div class="monthPreview">
   <small>${p.planned?'With planned housing':'Recorded spending'}</small><strong>${amount}</strong>
   ${p.planned?`<div class="stackRecord">${housingNote(p)}<small>Recorded total <b>${money(p.amount,true)}</b></small></div>`:''}
   <div class="stackRows">${rows}</div>
   ${btn('homeDays','View daily chart'+ic('arrow',16),'','primary',p.key)}
  </div>`);
 }
 function act(a,v){
  if((a==='homeRange'&&[1,3,6,12,36].includes(+v))||
     (a==='homeHousing'&&['plan','recorded'].includes(v))||
     (a==='homeMode'&&zoom===1&&['running','daily'].includes(v))){
   if(a==='homeRange')zoom=+v;
   else if(a==='homeHousing')usePlan=v==='plan';
   else{
    dayMode=v;
    try{globalThis.localStorage?.setItem(modeKey,v)}catch{} // Still works in memory when storage is blocked.
   }
   $('.spendColumn').innerHTML=stackedChart();
   Motion.chart();
   $(`[data-act="${a}"][aria-pressed=true]`)?.focus?.({preventScroll:true})
   return;
  }
  if(a==='homeExplain')modal('Reading the chart',`<p>The headline shows the selected month’s recorded spending. For an open month, the average compares earlier months through the same day as the most recent expense.</p>
   <p>In 1M, <b>Running total</b> adds up spending from the first of the month through each day. The gold line is your average for the same day in the last three months. <b>Daily net spend</b> shows that day’s purchases less refunds. Both exclude income, transfers and investments.</p>
   <p>Monthly bars include all recorded days in earlier months. Housing sits at the base. The other colours keep the same order across the range, with larger categories first. Credits extend below zero. A dash marks a month without expense records.</p>
   ${housingPlan()?`<p><b>Plan</b> uses your current Housing budget once in each month with expenses. It replaces recorded housing for comparison only. <b>Recorded</b> uses the actual charges and credits. Neither changes your transactions, averages or budget.</p>`:''}
   <p>Select a bar for the full breakdown. Select a category to explore its recorded transactions.</p>`);
  if(hidden||demo)return;
  if(a==='homeDays'){zoom=1;goMonth(v);return}
  if(a==='homeCategory'){
   const [m,name]=v.split('|');
   dialog.close();month=m;period='month';drill(name);return
  }
  if(a==='homePoint'){
   const item=chartData().points.find(p=>p.key===v);
   if(!item)return;
   if(v.length===7){monthDetails(item);return}
   const rows=state.transactions.filter(t=>t.date===v&&expenses.includes(t.category));
   const heading=dailyNet()?'Daily net spend':'Month to date';
   const summary=`<div class="stackSummary"><strong>${heading} · ${money(item.total,true)}</strong>${breakdown(ranked(item.parts))}</div>`;
   const context=dailyNet()?'Month to date · '+money(item.amount,true):money(sum(rows),true)+' recorded that day';
   modal(dateLabel(v),`${summary}<p>${context} · ${rows.length} ${rows.length===1?'entry':'entries'}</p>${table(rows)}`,null,true)
  }
 }
 globalThis.Home={view,act,series,comparison};
})();
