// Home chart. The selected month is always the headline, regardless of chart zoom.
(() => {
 'use strict';
 let zoom=1;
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
   const parts=expenses.map(name=>({name,cents:values?.get(name)?.[d]||0})).filter(p=>p.cents);
   return {key,amount:values?net(k,d)/100:null,parts,average,count:prior.length};
  }
  if(span!==1){
   const normal=mean(cut);
   return Array.from({length:span},(_,i)=>{
    const key=add(m,i-span+1);
    return point(key,key,cut,normal);
   })
  }
  const size=Math.min(cut,new Date(Date.UTC(+m.slice(0,4),+m.slice(5),0)).getUTCDate());
  return Array.from({length:size+1},(_,i)=>point(
   i?m+'-'+String(i).padStart(2,'0'):'',m,i,mean(i===size&&m<date.slice(0,7)?31:i)
  ))
 };
 const caption=(key,long=false)=>key.length===7?mName(key,!long):new Date(key+'T12:00').toLocaleString('en-US',{month:'short',day:'numeric'});
 const dot=name=>'<i aria-hidden="true" style="background:'+color[name]+'"></i>';
 const breakdown=parts=>parts.map(({name,cents})=>
  '<span class="stackAmount">'+dot(name)+name+'<b>'+money(cents/100,true)+'</b></span>'
 ).join('');
 const axisLabel=new Intl.NumberFormat('en-CA',{style:'currency',currency:'CAD',notation:'compact',maximumFractionDigits:2});
 function bars(points){
  const categories=expenses.filter(name=>points.some(p=>p.parts.some(v=>v.name===name)));
  const totals=points.map(p=>p.parts.reduce((s,v)=>{
   s[v.cents>0?'up':'down']+=Math.abs(v.cents);return s;
  },{up:0,down:0}));
  const up=Math.max(...totals.map(t=>t.up)),down=Math.max(...totals.map(t=>t.down));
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
   const segments=p.parts.filter(s=>(s.cents>0)===positive).map(({name,cents})=>
    `<i style="height:${100*Math.abs(cents)/total}%;background:${color[name]}"></i>`
   ).join('');
   return `<span aria-hidden="true" class="stackSide ${positive?'stackUp':'stackDown'}" style="height:${pct(total)}%;bottom:${pct(positive?low:low-total)}%">${segments}</span>`;
  }
  const columns=points.map((p,i)=>{
   const title=caption(p.key,true),amount=p.amount===null?'No records':money(p.amount,true);
   const avg=p.average===null?'':'Prior average '+money(p.average,true);
   const description=[title,amount,...p.parts.map(v=>v.name+' '+money(v.cents/100,true)),avg].filter(Boolean).join(' · ');
   return `<button type="button" data-act="homePoint" data-val="${p.key}" class="plain stackHit" aria-label="${esc(description)}" style="left:${100*i/points.length}%;width:${100/points.length}%">
    ${stack(p,true,totals[i].up)}${stack(p,false,totals[i].down)}
    ${p.amount===null?`<i class="stackGap" style="bottom:${pct(low)}%"></i>`:''}
   </button><div class="stackTip" aria-hidden="true" style="--at:${index(i)}%">
    <div>${title}<b>${amount}</b></div>${breakdown(p.parts)}${avg?'<small>'+avg+'</small>':''}
   </div>`
  }).join('');
  const marks=Math.min(points.length,zoom===6?6:zoom>12?4:5);
  const labels=Array.from({length:marks},(_,j)=>{
   const i=marks===1?0:Math.round(j*(points.length-1)/(marks-1)),key=points[i].key;
   const priorYear=key.slice(0,4)!==month.slice(0,4);
   const showYear=zoom>12||(priorYear&&(zoom!==6||i===0));
   const title=zoom===1?caption(key):caption(key).slice(0,3)+(showYear?' ’'+key.slice(2,4):'');
   return `<small style="left:${index(i)}%">${title}</small>`
  }).join('');
  return `<div class="homePlot stackPlot" role="group" aria-label="${zoom===1?'Running daily':'Monthly'} spending by category">
   ${ticks.join('')}${columns}
  </div>
  <div class="stackDates" aria-hidden="true">${labels}</div>
  <div class="stackKey" role="group" aria-label="Explore categories">
   ${categories.map(name=>btn('detail',dot(name)+name,'','plain',name)).join('')}
  </div>`;
 }
 function stackedChart(){
  const points=series(state.transactions,month,today,zoom).filter(p=>p.key);
  const last=points.at(-1),known=points.some(p=>p.amount!==null);
  const basis=last.count+' prior '+(last.count===1?'month':'months');
  const cov=CheckView.cover();
  const subtitle=month===current?'through day '+cov.day:'full months';
  const diff=last.amount!==null&&last.average!==null?Math.round((last.amount-last.average)*100)/100:null;
  return `<section class="spendingHero">
   <div class="row plotTop"><div class="inline"><h2>Spending</h2>${iconBtn('hide',hidden?'hide':'eye','Toggle chart amounts')}</div>${btn('detail','Explore'+ic('arrow',15),'','link')}</div>
   <div class="homeNumber">${hidden?'••••••':last.amount===null?'—':money(last.amount,true)}</div>
   <div class="homeDelta">${hidden?mName(month):last.amount===null?'No expense records for this month':month>current?'No expenses recorded yet':diff===null?'No prior comparison available':`<b class="${diff>0?'higher':diff<0&&!cov.partial?'lower':''}">${delta(diff,true)}${last.average>0?' ('+Math.abs(100*diff/last.average).toFixed(1)+'%)':''}</b> vs. average · ${subtitle}`}</div>
   ${known&&!hidden?`<div class="stackDesc"><span>${zoom===1?'Running total by day':'Monthly spending'}</span>${last.average!==null?`<span>Avg. ${money(last.average,true)} · ${basis}</span>`:''}${iconBtn('homeExplain','info','How the chart works')}</div>${bars(points)}`:`<div class="homeBlank">${hidden?'Chart hidden':btn('import','Import a statement to begin','upload')}</div>`}
   <div class="homeRanges"><div class="rangeCaps" role="group" aria-label="Chart period">${[[1,'1M'],[3,'3M'],[6,'6M'],[12,'1Y'],[36,'3Y']].map(([n,l])=>`<button type="button" data-act="homeRange" data-val="${n}" aria-pressed="${zoom===n}">${l}</button>`).join('')}</div>${!hidden&&month===current&&cov.previous?btn('goto','Review '+mName(cov.previous,true)+ic('arrow',14),'','link',cov.previous):''}</div>
  </section>`
 }
 function monthCard(t){
  const balance=t.available;
  const noPay=month<current&&t.planned;
  const values=[[t.planned?'Planned income':'Recorded income',t.income,'Income'],['Expenses',t.spend,'Budgets'],[month<current?'Invested':'Goals & investments',t.saved,'Goals']];
  return `<section class="monthSheet"><div class="row"><h2>${mName(month)}</h2>${iconBtn('math','info','How this is calculated')}</div>
   <div class="monthSum"><small>${noPay?'Recorded spending':balance<0?'Estimated shortfall':'Estimated income left after goals'}</small><strong>${hidden?'••••':money(noPay?t.spend:Math.abs(balance),true)}</strong></div>
   ${values.map(([l,v,k])=>btn('nav',`<span class="grow">${l}</span><b>${hidden?'••••':noPay&&k==='Income'?'—':money(v,true)}</b>${ic('right',13)}`,'','plain monthValue',k)).join('')}
   ${link('Review budgets','Budgets')}</section>`
 }
 function view(){
  const t=totals(month);
  return Desk.layout(t,stackedChart,monthCard)
 }
 function act(a,v){
  if(a==='homeRange'&&[1,3,6,12,36].includes(+v)){
   zoom=+v;
   $('.spendColumn').innerHTML=stackedChart();
   $('.homeRanges [aria-pressed=true]')?.focus?.({preventScroll:true})
  }
  if(a==='homeExplain')modal('Reading the chart',`<p>Each colour represents a spending category. Choose a category below the bars to explore it.</p><p>In 1M, each bar adds up the month’s spending through that date. Select a bar to see the running totals and that day’s transactions. The comparison uses up to three prior months.</p><p>Longer ranges show one bar per month. Select a month to see its daily chart. The average uses earlier months with records in the selected range. For the current month, comparisons stop at the latest recorded expense or credit. Some accounts may be incomplete.</p><p>Refunds reduce category spending. A category with a net credit extends below zero. A grey dash marks a month without records. Income, transfers and investments are excluded.</p>`);
  if(a==='homePoint'){
   if(v.length===7){zoom=1;goMonth(v);return}
   const rows=state.transactions.filter(t=>t.date===v&&expenses.includes(t.category));
   const item=series(state.transactions,month,today,1).find(p=>p.key===v);
   const summary=item?.parts.length?`<div class="stackSummary"><strong>Month to date · ${money(item.amount,true)}</strong>${breakdown(item.parts)}</div>`:'';
   modal(dateLabel(v),`${summary}<p>${money(sum(rows),true)} recorded that day · ${rows.length} ${rows.length===1?'entry':'entries'}</p>${table(rows)}`,null,true)
  }
 }
 globalThis.Home={view,act,series};
})();
