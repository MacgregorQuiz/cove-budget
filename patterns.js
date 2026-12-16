'use strict';

// Keep missing income and missing expense coverage distinct from recorded zeroes.
function patternMonths(){
 const records=new Map();
 for(let i=lookback;i>=0;i--){
  const m=add(month,-i);
  records.set(m,{month:m,income:null,spend:null,byCategory:new Map()});
 }
 for(const t of state.transactions){
  if(t.date>today)continue;
  const r=records.get(t.date.slice(0,7));
  if(!r)continue;
  const amount=Math.round(t.amount*100);
  if(t.category==='Income')r.income=(r.income??0)-amount;
  else if(expenses.includes(t.category)){
   r.spend=(r.spend??0)+amount;
   r.byCategory.set(t.category,(r.byCategory.get(t.category)||0)+amount);
  }
 }
 return [...records.values()].map(r=>({
  ...r,label:mName(r.month),short:mName(r.month,true).split(' ')[0].slice(0,3)+' ’'+r.month.slice(2,4),
  difference:r.income===null||r.spend===null?null:r.income-r.spend
 }));
}
function patternAmount(cents){
 if(cents===null)return '—';
 if(cents!==0&&Math.abs(cents)<100)return money(cents/100,true);
 return money(cents/100);
}
function patternPanel(){
 const months=patternMonths();
 const groups=expenses.map(cat=>{
  const values=months.map(r=>r.spend===null?null:r.byCategory.get(cat)||0);
  const size=values.reduce((sum,v)=>sum+Math.abs(v),0);
  return {cat,values,size,max:Math.max(0,...values)};
 }).filter(g=>g.size||months.some(r=>r.byCategory.has(g.cat))).sort((a,b)=>b.size-a.size);
 if(!groups.length)return '';
 function cell({cat,max},value,i){
  if(value===null)return '<td><span class="pat-gap" aria-label="No spending records">—</span></td>';
  const level=value<0?'credit':value===0?0:Math.ceil(5*value/max);
  const text=`${cat} · ${months[i].label} · ${money(value/100,true)}`;
  return `<td><button type="button" class="pat-cell pat-${level}" data-act="heat" data-val="${esc(cat)}|${months[i].month}" title="${esc(text)}" aria-label="${esc(text)}">${patternAmount(value)}</button></td>`;
 }
 const credits=groups.some(g=>g.values.some(v=>v<0));
 return `<section class="section pat">
  <div class="row pat-top"><h2>Spending by month</h2><div class="pat-scale">Less ${[1,2,3,4,5].map(i=>`<i class="pat-${i}"></i>`).join('')} More</div></div>
  <p>Darker cells mark higher spending within each category. Choose an amount to see purchases. Scroll sideways for earlier months.</p>
  <div class="pat-scroll" role="region" aria-label="Monthly spending by category" tabindex="0">
   <table class="pat-matrix" style="min-width:${136+months.length*71}px"><thead><tr><th scope="col">Category</th>${months.map(m=>`<th scope="col" title="${m.label}">${m.short}</th>`).join('')}</tr></thead>
   <tbody>${groups.map(g=>`<tr><th scope="row"><i style="background:${color[g.cat]}"></i>${esc(g.cat)}</th>${g.values.map((v,i)=>cell(g,v,i)).join('')}</tr>`).join('')}</tbody></table>
  </div>
  <small>${months.some(r=>r.spend===null)?'Dashes mark months without spending records. ':''}${credits?'Purple means refunds exceeded purchases. ':''}Partial statements may understate spending. The current month runs through today.</small>
 </section>`;
}
function cashPanel(){
 const months=patternMonths();
 const amounts=months.flatMap(r=>[r.income,r.spend]).filter(n=>n!==null);
 if(!amounts.length)return '';
 const lo=Math.min(0,...amounts),hi=Math.max(0,...amounts),step=Math.max(1,(hi-lo)/4);
 const power=10**Math.floor(Math.log10(step));
 const unit=[1,2,2.5,5,10].map(v=>Math.ceil(v*power)).find(v=>v>=step);
 const bottom=Math.floor(lo/unit)*unit,top=Math.max(bottom+unit,Math.ceil(hi/unit)*unit);
 const pct=n=>100*(n-bottom)/(top-bottom);
 const ticks=Array.from({length:1+(top-bottom)/unit},(_,i)=>bottom+i*unit);
 const pos=(n)=>`style="bottom:${pct(n)}%"`;
 const bar=(v,kind)=>{
  if(v===null)return `<i class="pat-absent" ${pos(0)}>—</i>`;
  return `<i class="pat-bar pat-${kind} ${v<0?'pat-negative':''}" style="bottom:${pct(Math.min(v,0))}%;height:${100*Math.abs(v)/(top-bottom)}%"></i>`;
 };
 const exact=n=>n===null?'missing':money(n/100,true);
 const column=r=>{
  const missing=r.income===null&&r.spend===null;
  const description=`${r.label} · Income ${exact(r.income)} · Spending ${exact(r.spend)} · Difference ${exact(r.difference)}`;
  const label=`<span class="pat-bars">${bar(r.income,'income')}${bar(r.spend,'spend')}</span><span>${r.short}</span><b class="${r.difference===null?'':r.difference<0?'bad':'good'}">${patternAmount(r.difference)}</b>`;
  if(missing)return `<div class="pat-col" aria-label="${r.label} · No records">${label}</div>`;
  return `<button type="button" class="pat-col" data-act="flow" data-val="${r.month}" aria-label="${description}" title="${description}">${label}</button>`;
 };
 return `<section class="section pat">
  <div class="row pat-top"><h2>Income vs. spending</h2><div class="pat-key"><i class="pat-income"></i>Income<i class="pat-spend"></i>Spending</div></div>
  <p>The figure below each month is recorded income minus spending. Select a month to review its activity.</p>
  <div class="pat-chart">
   <div class="pat-axis" aria-hidden="true">${ticks.map(n=>`<span ${pos(n)}>${patternAmount(n)}</span>`).join('')}</div>
   <div class="pat-scroll" role="region" aria-label="Recorded cash flow by month" tabindex="0">
    <div class="pat-columns">
     <div class="pat-grid" aria-hidden="true">${ticks.map(n=>`<i ${pos(n)} class="${n===0?'pat-base':''}"></i>`).join('')}</div>
     ${months.map(column).join('')}
    </div>
   </div>
  </div>
  <small>Dashes mean income or spending records are missing. Net spending includes refunds. Investments and transfers are excluded. Incomplete months can distort the difference.</small>
 </section>`;
}
