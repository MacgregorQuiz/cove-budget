// Home chart. The selected month is always the headline, regardless of chart zoom.
(() => {
 'use strict';
 let zoom=1;
 const series=(transactions,m,date,span)=>{
  const cut=Checkin.coverage(transactions,m,date).day;
  const buckets=new Map(),start=add(m,span===1?-3:1-span);
  for(const t of transactions){
   const k=t.date.slice(0,7);
   if(!expenses.includes(t.category)||k<start||k>m||t.date>date)continue;
   if(!buckets.has(k))buckets.set(k,Array(32).fill(0));
   buckets.get(k)[Number(t.date.slice(-2))]+=Math.round(t.amount*100);
  }
  const net=(k,d)=>buckets.has(k)?buckets.get(k).slice(0,d+1).reduce((x,y)=>x+y,0)/100:null;
  const mean=a=>a.length?Math.round(a.reduce((x,y)=>x+y,0)*100/a.length)/100:null;
  const prior=[...buckets.keys()].filter(k=>k!==m);
  if(span!==1){
   const normal=mean(prior.map(k=>net(k,cut)));
   return Array.from({length:span},(_,i)=>{
    const key=add(m,i-span+1);
    return {key,amount:net(key,cut),average:normal,count:prior.length}
   })
  }
  const size=Math.min(cut,new Date(Date.UTC(+m.slice(0,4),+m.slice(5),0)).getUTCDate());
  return Array.from({length:size+1},(_,i)=>({
   key:i?m+'-'+String(i).padStart(2,'0'):'',amount:net(m,i),average:mean(prior.map(k=>net(k,i===size && m<date.slice(0,7)?31:i))),count:prior.length
  }))
 };
 const caption=(key,long=false)=>key?key.length===7?mName(key,!long):new Date(key+'T12:00').toLocaleString('en-US',{month:'short',day:'numeric'}):'Start';
 function lineChart(){
  const points=series(state.transactions,month,today,zoom),n=points.length;
  const last=points.at(-1),known=points.some(p=>p.amount!==null);
  const basis=last.count+' prior '+(last.count===1?'month':'months');
  const cov=CheckView.cover();
  const subtitle=month===current?'through day '+cov.day:'full months';
  const diff=last.amount!==null&&last.average!==null?Math.round((last.amount-last.average)*100)/100:null;
  const all=points.flatMap(o=>[o.amount,o.average]).filter(x=>x!==null);
  const min=Math.min(...all,0),max=Math.max(...all,0),x=i=>8+i*684/(n-1),y=v=>187-170*(v-min)/(max-min||1);
  const hit=i=>{const pct=x(i)/7,width=Math.min(12,97.7/(n-1)),a=Math.max(0,pct-width/2),b=Math.min(100,pct+width/2);
   return 'left:'+a+'%;width:'+(b-a)+'%;--anchor:'+((pct-a)*100/(b-a))+'%;'
  };
  function draw(key){
   let d='',next='M';
   const dots=[];
   points.forEach((p,i)=>{
    if(p[key]===null){next='M';return}
    const loc=x(i).toFixed(1)+' '+y(p[key]).toFixed(1);
    d+=next+loc;next='L';
    if(key==='amount'&&zoom!==1)dots.push(`<circle cx="${x(i)}" cy="${y(p[key])}" r="3.7" fill="#232321"/>`)
   });
   if(!d)return '';
   const fill=key==='amount'&&zoom===1?`<path d="${d}L692 195H8Z" fill="url(#homeWash)" />`:'';
   return fill+`<path d="${d}" fill="none" stroke="${key==='amount'?'#222221':'#aaa69e'}" stroke-width="${key==='amount'?2.7:1.8}" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" ${key==='amount'?'':'stroke-dasharray="3 6"'}/>${dots.join('')}`
  }
  const marks=[...new Set(Array.from({length:Math.min(5,n)},(_,i)=>Math.round(i*(n-1)/(Math.min(n,5)-1))))];
  
  const unit=month.slice(0,4);
  return `<section class="spendingHero">
   <div class="row"><div class="inline"><h1>Spending</h1>${iconBtn('hide',hidden?'hide':'eye','Toggle chart amounts')}</div>${calendar()}</div>
   <div class="homeNumber">${hidden?'••••••':last.amount===null?'—':money(last.amount,true)}</div>
   <div class="homeDelta">${hidden?mName(month):last.amount===null?'No expense records for this month':month>current?'No expenses recorded yet':diff===null?'No prior comparison available':`<b class="${diff>0?'higher':diff<0&&!cov.partial?'lower':''}">${delta(diff,true)}${last.average>0?' ('+Math.abs(100*diff/last.average).toFixed(1)+'%)':''}</b> vs. average · ${subtitle}`}</div>
   ${!hidden&&month===current&&cov.previous?`<div class="ciPeriod"><span>${cov.partial?'Partial month · ':''}${cov.last?'Last expense or credit on '+dateLabel(cov.last):'No expenses yet'}</span>${btn('goto','Review '+mName(cov.previous,true)+ic('arrow',14),'','link',cov.previous)}</div>`:''}
   ${known&&!hidden?`<div class="homePlot">
    <svg viewBox="0 0 700 196" preserveAspectRatio="none" aria-label="${zoom===1?'Cumulative daily expenses':'Net spending by month'} and prior average" role="img">
     <defs><linearGradient id="homeWash" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e7d6ab" stop-opacity=".56"/><stop offset="1" stop-color="#fbf6ec" stop-opacity=".06"/></linearGradient></defs>
     <path d="M8 187H692" stroke="#e9e7e0" stroke-width="1"/>
     ${draw('amount')}${draw('average')}
     ${last.amount!==null?`<circle cx="692" cy="${y(last.amount)}" r="8" fill="#282725" opacity=".12"/><circle cx="692" cy="${y(last.amount)}" r="4.2" fill="#222"/>`:''}
    </svg>
    ${points.map((p,i)=>p.key?`<button type="button" aria-label="${caption(p.key,true)} · ${p.amount===null?'Missing':money(p.amount,true)}" data-act="homePoint" data-val="${p.key}" class="homePoint plain ${x(i)<109?'toRight':x(i)>591?'toLeft':''}" style="${hit(i)}" ><span>${caption(p.key,true)}<b>${p.amount===null?'No records':money(p.amount,true)}</b>${p.average===null?'':'Avg. '+money(p.average,true)}</span></button>`:'').join('')}
   </div><div class="homeDates">${[...new Set(marks)].map(i=>`<small>${points[i].key?zoom===1?caption(points[i].key):caption(points[i].key).split(' ')[0]+(zoom>12||points[i].key.slice(0,4)!==unit?' ’'+points[i].key.slice(2,4):''):'Start'}</small>`).join('')}</div>`:`<div class="homeBlank">${hidden?'Chart hidden':btn('import','Import a statement to begin','upload')}</div>`}
   <div class="homeLegend"><span>${zoom===1?'Running total':'Monthly total'}</span>${last.average!==null?`<span>Average · ${basis}</span>`:''}${iconBtn('homeExplain','info','How the chart works')}</div>
   <div class="homeRanges"><div class="rangeCaps" role="group" aria-label="Chart period">${[[1,'1M'],[3,'3M'],[6,'6M'],[12,'1Y'],[36,'3Y']].map(([n,l])=>`<button type="button" data-act="homeRange" data-val="${n}" aria-pressed="${zoom===n}">${l}</button>`).join('')}</div>${btn('detail','Explore'+ic('arrow',15),'','link')}</div>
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
  return `${Audit.budget()}<div class="overviewGrid"><div class="spendColumn">${lineChart()}</div>${Progress.panel()}</div>
   ${RewardView.teaser()}
   <div class="overviewGrid lower">${Progress.goalList(true)}${monthCard(t)}</div>
   <div class="deskGrid">${Payday.summary()}${Weekly.summary()}${Wealth.summary()}${BillWatch.summary()}</div>
   <div class="grid section">${donut(t)}${chartPanel(range,true)}</div>
   ${changesCard()}${checkPanel()}
   <section class="section"><div class="row"><h2>Recent transactions</h2>${link('View all','Transactions')}</div>${table(t.rows,5)}</section>`
 }
 function act(a,v){
  if(a==='homeRange'&&[1,3,6,12,36].includes(+v)){
   zoom=+v;
   $('.spendColumn').innerHTML=lineChart();
   $('.homeRanges [aria-pressed=true]')?.focus?.({preventScroll:true})
  }
  if(a==='homeExplain')modal('Reading the chart',`<p>The headline shows net expenses in the selected month. The one-month view adds up activity each day. The dotted line averages the same days across up to three earlier months with records. For past months the last point includes every day, even when an earlier month was longer.</p><p>Longer ranges show separate monthly totals. The dotted line averages earlier months shown. When viewing this month, each period stops at the day of the latest recorded expense or credit. This can be earlier than today. Even then, some accounts may be missing charges. Missing months are skipped and partial records can distort comparisons.</p><p>Choose a date to see entries. Transfers, investments and deposits are excluded. Credits reduce expenses.</p>`);
  if(a==='homePoint'){
   if(v.length===7){zoom=1;goMonth(v);return}
   const rows=state.transactions.filter(t=>t.date===v&&expenses.includes(t.category));
   modal(dateLabel(v),`<p>${money(sum(rows),true)} recorded that day · ${rows.length} entries</p>${table(rows)}`,null,true)
  }
 }
 globalThis.Home={view,act,series};
})();
