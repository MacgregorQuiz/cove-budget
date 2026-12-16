'use strict';
// The active month is always separate from the historical baseline.
const timeWindows=[3,6,12,24,36,60];
const metricNames={spend:'Net spend',purchases:'Purchases',averagePurchase:'Average purchase',refunds:'Refunds'};
let metric='spend', wholeMonths=false;
function trendOptions(){
 return {lookback,account,day:month===current&&!wholeMonths?Number(today.slice(-2)):31}
}
function rangeButtons(){
 return `<div class="periods" role="group" aria-label="Prior months to compare">${timeWindows.map(n=>`<button type="button" data-act="window" data-val="${n}" aria-label="Prior ${n} months" aria-pressed="${n===lookback}">${n<12?n+'M':n/12+'Y'}</button>`).join('')}</div>`
}
const trendShort=m=>new Date(m+'-12T12:00').toLocaleString('en-US',{month:'short'});
function scaleFor(values,integer=false){
 const all=values.filter(Number.isFinite), high=Math.max(...all,integer?1:.01), low=Math.min(...all,0);
 const step0=(high-low)/4, magnitude=10**Math.floor(Math.log10(step0));
 const step=Math.max(integer?1:.01,[1,1.5,2,2.5,3,4,5,6,8,10].map(i=>i*magnitude).find(i=>i>=step0)||magnitude*10);
 const top=Math.ceil(high/step),bottom=Math.floor(low/step);
 return {ticks:Array.from({length:top-bottom+1},(_,i)=>Math.round((top-i)*step*10000)/10000),
  pos:v=>100*(top*step-v)/((top-bottom)*step)}
}
function metricLabel(v,compact=false,type=metric){
 if(v==null)return '—';
 if(type==='purchases')return (+v.toFixed(1)).toLocaleString('en-CA');
 return compact&&Math.abs(v)>=1000?(v<0?'−':'')+'$'+Number((Math.abs(v)/1000).toFixed(2))+'k':money(v,!compact||v%1!==0)
}
function trendBaseline(series,type){
 if(!series.comparison.months.length)return null;
 if(type==='spend')return series.comparison.average;
 const values=series.months.slice(0,-1).map(x=>x[type]).filter(Number.isFinite);
 return values.length?values.reduce((a,b)=>a+b,0)/values.length:null
}
function chartSummary(row){
 const msg=!row.observed?'No expense records':row[metric]==null?'No purchases':metricLabel(row[metric]);
 return `${mName(row.month,true)} · ${msg}${row.observed?' · '+row.accounts+' account'+(row.accounts===1?'':'s'):''}`
}
function monthBars(series){
 const {months,comparison:d}=series,nowRow=months.at(-1),avg=trendBaseline(series,metric);
 const int=metric==='purchases',scale=scaleFor([...months.map(r=>r[metric]),avg],int),base=scale.pos(0);
 const grid=scale.ticks.map(v=>`<span style="top:${scale.pos(v)}%">${metricLabel(v,true)}</span>`).join('');
 const tickEvery=lookback<=12?1:lookback<=24?2:lookback<=36?3:6;
 const cols=months.map((r,i)=>{
  const v=r[metric],pos=scale.pos(v??0),last=i===months.length-1;
  const title=chartSummary(r),label=!(i%tickEvery);
  const cls=!r.observed?'missing':v===null?'na':v===0?'zero':v<0?'negative':'';
  return `<button class="plain trendColumn ${cls} ${last?'selected':''}" type="button" data-act="trendMonth" data-val="${r.month}" data-readout="${esc(title)}" aria-label="${esc(title)}" title="${esc(title)}">
  <span class="columnFill" style="top:${Math.min(pos,base)}%;height:${Math.abs(pos-base)}%">${r.observed?'':'–'}</span>
  ${label?`<span class="axisMonth">${trendShort(r.month)}<small>’${r.month.slice(-2)}</small></span>`:''}
  ${lookback<=6&&v!=null?`<span class="columnValue" style="${v<0?'top:'+pos+'%':'bottom:'+(100-pos)+'%'}">${metricLabel(v,true)}</span>`:''}
  </button>`
 }).join('');
 const note=metric==='averagePurchase'?'Average purchase uses positive charges only. The line averages months with purchases.':metric==='refunds'?'Refunds are shown as positive amounts.':metric==='purchases'?'Counts include positive purchases only.':'Refunds reduce net spending.';
 const minWidth=months.length*(lookback<=6?51:lookback<=12?39:lookback<=24?28:21);
 const hasGaps=months.some(m=>!m.observed),limited=months.some(m=>m.observed&&m.accounts<Math.max(...months.map(r=>r.accounts)));
 return `<div class="trendWrap">
 <div class="row trendHeader"><h2>Monthly trend</h2>${select('metric',Object.entries(metricNames),metric,'Chart metric')}</div>
 <div class="row chartGuide"><div class="guideRow"><span class="currentKey">${mName(month,true)}</span>${avg!=null?`<span class="meanKey">Prior average <b>${metricLabel(avg)}</b></span>`:''}</div>
 <output class="readout" id="barReadout">${chartSummary(nowRow)}</output></div>
 <div class="barPlot">
 <div class="priceTicks">${grid}</div>
 <div class="trendScroll"><div class="barSpace" style="min-width:${minWidth}px">
 ${scale.ticks.map(v=>`<i class="hLine ${v===0?'baseline':''}" style="top:${scale.pos(v)}%"></i>`).join('')}
 <div class="columnSet">${cols}</div>
 ${avg!=null?`<i class="avgLine" style="top:${scale.pos(avg)}%"></i>`:''}
 </div></div></div>
 <small class="graphNote">Select a bar for its transactions. ${note} Average uses ${d.months.length} of ${lookback} prior months with records. ${hasGaps?'Dashes mark missing months. ':''}${limited?'Account coverage varies. ':''}${month===current?(wholeMonths?'Current month is incomplete. Earlier months use all days.':'Every month is compared through day '+trendOptions().day+'.'):''}</small>
 </div>`
}
function dailyPace(){
 const {points}=Trends.pace(state.transactions,month,category,trendOptions());
 const scale=scaleFor(points.flatMap(p=>[p.average,p.spend])),x=i=>i/points.length*600,y=v=>scale.pos(v)*1.6;
 const curve=k=>points[0][k]==null?'':`M0 ${y(0)} `+points.map((p,i)=>`L${x(i+1)} ${y(p[k])}`).join(' ');
 const line=curve('spend'),reference=curve('average');
 const label=p=>`Day ${p.day} · ${p.spend===null?'—':money(p.spend,true)}${p.average==null?'':' vs '+money(p.average,true)}`;
 return `<section><div class="row"><h2>Daily spending pace</h2><small>${trendShort(month)}</small></div>
 <div class="guideRow"><span class="currentKey">Cumulative</span><span class="meanKey">Typical pace</span></div>
 <div class="paceChart"><div class="priceTicks">${scale.ticks.map(v=>`<span style="top:${scale.pos(v)}%">${metricLabel(v,true,'spend')}</span>`).join('')}</div>
 <div class="pathField"><svg viewBox="0 0 600 160" preserveAspectRatio="none" role="img" aria-label="Cumulative spend against the prior daily average">
 ${scale.ticks.map(v=>`<path d="M0 ${y(v)}H600" stroke="#dce6e3" stroke-dasharray="4 4"/>`).join('')}
 ${line?`<path d="${line} L600 ${y(0)} H0Z" fill="#bce3d7" opacity=".43"/><path d="${line}" fill="none" stroke="#087a62" stroke-width="2.5" vector-effect="non-scaling-stroke"/>`:''}
 ${reference?`<path d="${reference}" fill="none" stroke="#ae601b" stroke-width="2" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/>`:''}</svg>
 ${points.map((p,i)=>`<button type="button" data-act="dayRows" data-val="${p.day}" class="plain paceDay" data-pace="${label(p)}" aria-label="${label(p)}" style="left:${i/points.length*100}%;width:${100/points.length}%"></button>`).join('')}
 <div class="paceAxis">${[...new Set([1,7,14,21,28,points.length].filter(d=>d<=points.length&&(d===points.length||points.length-d>2)))].map(d=>`<small style="left:${100*d/points.length}%">${d}</small>`).join('')}</div>
 </div></div><output class="readout" id="paceReadout">${label(points.at(-1))}</output>
 <small class="graphNote">Select a day for its charges. The dashed line averages spending through each day of prior months.</small></section>`
}
function purchaseLens(d){
 const buys=arr=>arr.filter(r=>r.amount>0),now=buys(d.rows),prev=buys(d.priorRows),n=d.months.length;
 const measures=[
 ['Purchases',now.length,n?prev.length/n:null,true],
 ['Average purchase',now.length?sum(now)/now.length:null,prev.length?sum(prev)/prev.length:null],
 ['Refunds',sum(d.rows.filter(t=>t.amount<0))*-1||0,n?(-sum(d.priorRows.filter(t=>t.amount<0))/n||0):null]
 ];
 const rows=measures.map(([label,v,prior,count])=>{
  const max=Math.max(v||0,prior||0,.01),fmt=x=>x==null?'—':count?+x.toFixed(1):money(x,true);
  return `<div class="lensRow"><div class="row"><strong>${label}</strong><span>${fmt(v)} <small>vs ${fmt(prior)}</small></span></div>
  <div class="lensTrack"><i style="width:${(v||0)/max*100}%"></i><i style="width:${(prior||0)/max*100}%"></i></div></div>`
 }).join('');
 return `<section><h2>Frequency or price?</h2><div class="guideRow"><span class="currentKey">Selected month</span><span class="priorKey">Prior average</span></div>${rows}<small class="graphNote">Each pair has its own scale. Purchase size uses all individual purchases before refunds.</small></section>`
}
function weekPattern(d){
 const labels=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'],missing=!d.months.length;
 const bins=labels.map(()=>[0,0]);
 for(const [i,rows] of [d.rows,d.priorRows].entries())for(const t of rows)if(t.amount>0)bins[(new Date(t.date+'T12:00').getDay()+6)%7][i]+=Math.round(t.amount*100);
 const pairs=bins.map(([now,past])=>[now/100,past/100/(d.months.length||1)]),max=Math.max(.01,...pairs.flat());
 const peak=pairs.reduce((b,p,i)=>p[0]>pairs[b][0]?i:b,0);
 return `<section><h2>Spending by weekday</h2><div class="guideRow"><span class="currentKey">Purchases</span>${missing?'':'<span class="priorKey">Prior average</span>'}</div>
 <div class="weekPlot">${pairs.map(([v,p],i)=>{
  const msg=`${labels[i]} · ${money(v,true)}${missing?'':' vs '+money(p,true)}`;
  return `<button type="button" class="plain dayPair" data-act="weekday" data-val="${i}" title="${msg}" aria-label="${msg}"><span style="height:${v/max*100}%"></span><i style="height:${p/max*100}%"></i><small>${labels[i]}</small></button>`
 }).join('')}</div><small class="graphNote">${pairs[peak][0]>0?`${labels[peak]} led at ${money(pairs[peak][0],true)} before refunds. `:''}Select a weekday to see its purchases.</small></section>`
}
function merchantBars(d){
 const list=d.drivers.filter(g=>g.current>0).sort((a,b)=>b.current-a.current).slice(0,5);
 const total=d.drivers.reduce((v,g)=>v+Math.max(0,g.current),0);
 return `<section><h2>Top merchants</h2><p>Share of positive merchant totals after credits.</p>
 ${list.map(x=>btn('merchant',`<span class="grow"><span class="row"><strong>${esc(x.name)}</strong><span>${money(x.current,true)} · ${Math.round(x.current/total*100)}%</span></span>${bar(x.current/total*100,'#18886e')}</span>${ic('right',14)}`,'','plain topShop',x.name)).join('')||empty('No positive merchant totals in this period.')}</section>`
}
function trendDetail(){
 const series=Trends.series(state.transactions,month,category,trendOptions()),d=series.comparison;
 const n=d.months.length,selected=d.drivers.find(r=>r.name===selectedMerchant),big=d.drivers.find(r=>r.delta>0),rows=selected?.rows||d.rows,observed=series.months.at(-1).observed;
 const freq=x=>n?`${x.count} vs ${+(x.priorCount/n).toFixed(1)} typical entries`:`${x.count} entries`;
 const headline=!observed?'No expense records for this month and account.':!n?'No earlier months with recorded expenses in this range.':!d.count?'No entries in this category for the selected period.':!d.delta?'In line with your average.':`${money(Math.abs(d.delta),true)} ${d.delta>0?'above':'below'} average${d.average>0?' ('+Math.round(Math.abs(d.delta/d.average)*100)+'%)':''}${big?' · '+esc(big.name)+' added '+money(big.delta,true):''}`;
 return `<section class="trendDetail"><div class="row trendTools"><div class="inline">${select('category',[['','All spending'],...expenses],category,'Spending category')}${accountFilter()}</div>${rangeButtons()}</div>
 ${month===current?`<label class="check"><input type="checkbox" id="wholeMonths" ${wholeMonths?'checked':''}>Use full prior months instead of matching today’s date</label>`:''}
 <div class="stats">${stat(month===current?'Month to date':'Recorded spend',observed?money(d.current,true):'—')}${stat('Prior average',n?money(d.average,true):'—')}${stat('Change',observed&&n?delta(d.delta,true):'—',observed?changeClass(d.delta):'')}</div>
 ${monthBars(series)}
 <div class="notice focusTip"><span>${headline}</span>${big&&observed?btn('merchant','See change'+ic('arrow',15),'','link',big.name):''}</div>${observed?limitTip(d):''}</section>
 ${observed?`<div class="dualPlot section">${dailyPace()}${purchaseLens(d)}${weekPattern(d)}${merchantBars(d)}</div>`:''}
 <section class="section"><div class="row"><h2>What changed by merchant</h2>${selected?btn('merchant','Clear filter','close','link'):''}</div>
 <p>Choose a merchant to see individual charges and past activity. Changes include refunds.</p>
 <div class="driver labels"><span>Merchant</span><span>This month</span><span>Average</span><span>Change</span></div>
 ${d.drivers.map(x=>btn('merchant',`<span><strong>${esc(x.name)}</strong><small>${freq(x)}</small></span><span>${observed?money(x.current,true):'—'}</span><span>${n?money(x.average,true):'—'}</span><b class="${observed?changeClass(x.delta):''}">${n&&observed?delta(x.delta,true):'—'}${ic('right',14)}</b>`,'','driver plain '+(selected===x?'picked':''),x.name)).join('')||empty('No activity in this period.')}</section>
 <section class="section" id="purchases"><div class="row"><h2>${esc(selected?.name||'All purchases')}</h2>${selected?btn('merchant','All merchants','back','link'):''}</div>
 <p>${freq(selected||d)} · ${money(sum(rows),true)} net of credits</p>
 ${table(rows)}<details><summary>Previous transactions (${(selected||d).priorCount})</summary>${table((selected||d).priorRows)}</details></section>`
}
function chartRows(kind,value){
 const series=Trends.series(state.transactions,month,category,trendOptions());
 const data=series.months.find(r=>r.month===(kind==='trendMonth'?value:month));
 if(!data)return;
 let rows=data.rows,detail=mName(data.month);
 if(kind==='dayRows'){rows=rows.filter(t=>Number(t.date.slice(-2))===+value);detail=dateLabel(month+'-'+value.padStart(2,'0'))}
 if(kind==='weekday'){
  rows=rows.filter(t=>t.amount>0&&(new Date(t.date+'T12:00').getDay()+6)%7===+value);
  detail+= ' · '+['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][+value]
 }
 if(kind==='trendMonth'&&metric!=='spend')rows=rows.filter(t=>metric==='refunds'?t.amount<0:t.amount>0);
 const summary=kind==='trendMonth'?chartSummary(data):rows.length+' entries · '+money(sum(rows),true);
 modal((category||'Spending')+' · '+detail,`<div class="row trendHeader"><strong>${summary}</strong>${value!==month&&kind==='trendMonth'?btn('goto','Explore month','arrow','link',value):''}</div>
 ${trendOptions().day!==31?`<small>Compared through day ${trendOptions().day}</small>`:''}${table(rows)}`,null,true)
}
function attachTrends(){
 const area=main.querySelector('.trendScroll');
 if(area&&area.scrollWidth>area.clientWidth)area.scrollLeft=area.scrollWidth;
 for(const [selector,key,id] of [['.columnSet','readout','barReadout'],['.pathField','pace','paceReadout']]){
  const group=main.querySelector(selector),out=main.querySelector('#'+id);
  if(!group||!out)continue;
  const initial=out.textContent;
  group.onpointerover=group.onfocusin=e=>{let v=e.target.closest('button')?.dataset[key];if(v)out.textContent=v};
  group.onpointerleave=group.onfocusout=()=>{out.textContent=initial}
 }
}
