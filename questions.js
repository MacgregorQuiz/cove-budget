// Classify short questions locally using nearest examples in a TF-IDF space.
// Only the routing is learned. Each fact is computed from the open plan.
// A question is ephemeral and is never part of the cloud request.
(() => {
 'use strict';
 const examples={
  save:['where can I save more money','cut spending by dollars','save on my budget','how can I spend less','reduce expenses','find savings','trim my costs','help me save extra cash'],
  payday:['how much can I spend until payday','daily spending allowance','how much is safe to spend','can I afford this before pay day','what is left after bills until next paycheck','available cash today','paycheque'],
  wealth:['how much debt do I have','net worth','what do I owe','assets and liabilities','what are my balances','how much money do I have'],
  bills:['recurring expenses','subscription cost increases','did any bills go up','which subscriptions got more expensive','price hikes','check renewals'],
  week:['last week','weekly review','how did I do last week','review the past week','how much did I spend last week'],
  next:['next week spending','predict next seven days','forecast flexible spending','spend next 7 days','what will I spend next week'],
  category:['where is my money going','what drove the increase','why is spending up','above my average','what changed','what was my biggest purchase','how much did I spend','which merchants cost the most','show my spending','where did I overspend','largest expense','what category went up the most','biggest expense last month','how did I do this month','why was it higher','spending this month','am I overspending'],
  budget:['budget','am I over budget','how much budget is left','limit remaining','how much rolled over','rollovers','remaining budget']
 };
 const words=s=>s.toLowerCase().replace(/[^a-z0-9$., ]/g,' ').replace(/[$\d.,]+/g,' ').trim().split(/\s+/)
  .filter(w=>w&&!/^(a|an|the|was|did|does|i|have|can|this|on|is|by|to|how|my|me|do|of|it|what|are|any|much|in|at|for|with|and|than|some|get|show|please)$/.test(w));
 function vector(s){
  const features=new Map(),tokens=words(s);
  for(const [i,w] of tokens.entries()){
   features.set(w,1);
   if(i)features.set(tokens[i-1]+' '+w,1.5);
   const padded=' '+w+' ';
   for(let k=0;k<padded.length-2;k++)features.set(':'+padded.slice(k,k+3),.28)
  }
  return features
 }
 const docs=Object.entries(examples).flatMap(([label,list])=>list.map(q=>({label,v:vector(q)})));
 const frequency=new Map();
 for(const {v} of docs)for(const k of v.keys())frequency.set(k,(frequency.get(k)||0)+1);
 function normalize(v){
  let norm=0;
  for(const [k,f] of v){
   const weight=f*(1+Math.log((1+docs.length)/(1+(frequency.get(k)||0))));
   v.set(k,weight);norm+=weight**2
  }
  for(const [k,f] of v)v.set(k,f/Math.sqrt(norm));
  return v
 }
 for(const d of docs)normalize(d.v);
 function intent(q){
  const query=normalize(vector(q));
  const ordered=docs.map(({label,v})=>{
   let score=0;
   for(const [k,w] of query)score+=w*(v.get(k)||0);
   return {score,label}
  }).sort((a,b)=>b.score-a.score);
  return ordered[0].score<.23?'unknown':ordered[0].label
 }
 function box(){
  return `<form id="askCove" class="askCove" autocomplete="off">
   <label class="sr" for="askText">Ask about your spending</label>
   <input id="askText" maxlength="200" placeholder="Why was Social higher?" required>
   <button class="primary" type="submit">Ask Fiorino</button></form>
   <small>Ask about a category, a savings goal or payday. Questions stay on this device.</small>
   <div id="askAnswer" aria-live="polite" hidden></div>`
 }
 const aliases={Housing:/\b(rent|housing)\b/,Transport:/\b(transit|transport|transportation|rideshare|uber)\b/,Social:/\b(social|bars|nightlife)\b/,
  Dining:/\b(dining|restaurants?|eating out|takeout)\b/,Groceries:/\b(grocery|groceries)\b/};
 const format=x=>money(x,true);
 function answer(input,onFocus=()=>{}){
  const q=input.toLowerCase().trim();
  if(!q)return 'Enter a spending question.';
  const cat=expenses.find(c=>aliases[c]?.test(q)||new RegExp('\\b'+c.toLowerCase()+'\\b').test(q));
  const task=intent(q);
  const saving=/\b(save|cut back|spend less)\b/.test(q);
  const amount=q.match(/(?:\$\s*|\b)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\b/);
  const target=amount?Number(amount[1].replaceAll(',','')+'.'+(amount[2]||'0')):100;
  const period=/\blast month\b/.test(q)?add(current,-1):/\bthis month\b/.test(q)?current:month;
  const when=period===current?today:isoEnd(period);
  const snapshot=CheckView.cover(period);
  const label=mName(period)+(period===current?' through day '+snapshot.day+(snapshot.partial?' (partial records)':''):'');
  if(/\b(payday|pay day|paycheque|paycheck)\b/.test(q)||task==='payday'){
   const r=Payday.calculate(state.payday,today);
   if(r.status!=='ready')return `Confirm today’s cash, next payday and outstanding bills first. ${link('Review payday','Planning')}`;
   return `After ${format(r.reserved)} in commitments and a ${format(state.payday.buffer)} buffer, ${r.shortfall?'there’s a '+format(r.shortfall)+' shortfall':format(r.available)+' is available, or '+format(r.daily)+' a day'} before ${dateLabel(r.next)}. ${amount&&target>0&&!r.shortfall?(target>r.available?'That purchase would exceed the available cash by '+format(target-r.available)+'.':'That purchase would leave '+format(r.available-target)+'.'):''} ${link('Check the inputs','Planning')}`
  }
  if(task==='wealth'){
   const w=Wealth.timeline(state.wealth).at(-1);
   return (w?`Latest balances show ${format(w.assets)} of assets and ${format(w.debt)} of debt, giving ${format(w.net)} net worth. Balances may be from different dates. `:'Add current balances to calculate your assets and debt. ')+link('Review balances','Wealth')
  }
  if(task==='bills'||/\bsubscriptions?\b/.test(q)){
   const changes=BillWatch.detect(state.transactions,today,state.billwatch);
   return (changes.length?changes.slice(0,3).map(x=>`${esc(x.name)} rose from ${format(x.previous)} to ${format(x.current)} on ${dateLabel(x.date)}. Check whether the plan or fees changed. `).join(''):'No unreviewed price increases detected. Irregular bills may be missed. ')+link('Review subscriptions','Planning')
  }
  if(/\blast week\b/.test(q)||task==='week'&&!/\bnext\b/.test(q)){
   const w=Weekly.analyse(state.transactions,today);
   const entry=cat?w.categories.find(c=>c.name===cat):w;
   return `${dateLabel(w.start)} – ${dateLabel(w.end)} · ${cat||'All expenses'}. ${entry?.spend==null?'No records for this selection.':format(entry.spend)+' net spending.'+(entry.change===null?'':' That’s '+delta(entry.change,true)+' versus the prior weekly average.')} ${btn('weeklyOpen','See weekly report','','link')}`
  }
  if(period>current)return 'Choose the current month or an earlier month to review actual spending.';
  if(task==='next'||/\bnext (week|7 days|seven days)\b/.test(q)){
   if(period===month)onFocus('week');
   const prediction=Advisor.predict(state.transactions,when);
   if(prediction.status!=='ready')return 'Fiorino needs more recent, consecutive spending records for a seven-day estimate.';
   return `${dateLabel(prediction.start)} – ${dateLabel(prediction.end)} · Estimated flexible spending is ${money(prediction.estimate)} across Social, Dining, Shopping and Entertainment. ${prediction.tests?'Average error was '+format(prediction.error)+' over '+prediction.tests+' historical tests.':'Too little data to check accuracy.'} Use the payday planner to check available cash.`
  }
  const compareCategory=c=>Drivers.compare(state.transactions,period,c,{lookback,day:snapshot.day});
  const d=compareCategory(cat||'');
  const limit=Rolls.forMonth(state,period);
  if(!saving&&(task==='budget'||/\b(over budget|rolled over|rollover)\b/.test(q))){
   const frozen=Freeze.forMonth(state,period,today);
   if(frozen){
    const item=cat?frozen.item(cat):null;
    return `${label} · ${item?Freeze.name(item.name):'All categories'} · Spending freeze. ${format(item?item.spent:frozen.spend)} recorded against ${format(item?item.limit:frozen.limit)}. ${link('Check budgets','Budgets')}`;
   }
   const cap=cat?limit[cat].limit:sum(Object.values(limit),'limit');
   const base=cat?limit[cat].base:sum(Object.values(limit),'base');
   return `${label} · ${cat||'All categories'}. ${base?format(d.current)+' recorded against '+format(cap)+' including '+delta(cap-base,true)+' in rollovers. '+format(Math.abs(cap-d.current))+(cap>=d.current?' remains.':' over budget.'):'No base budget set.'} ${link('Check budgets','Budgets')}`
  }
  if(task==='save'||saving){
   if(!(target>0&&target<=1e6))return 'Choose a positive savings target up to $1,000,000.';
   if(cat&&!optionalCategories.includes(cat))return `Fiorino suggests cuts only in discretionary categories. Review your ${cat} entries before changing essentials. ${link('Check budgets','Budgets')}`;
   const categories=(cat?[cat]:optionalCategories).map(category=>{
    const v=compareCategory(category);return {category,average:v.average,spend:v.current,count:v.rows.filter(t=>t.amount>0).length}
   });
   const a=Advisor.allocate(categories,target);
   if(period===month&&!cat)onFocus('save',target);
   return `Based on ${label}, try a ${format(target)} reduction in a similar period. ${a.ideas.map(x=>`Cut ${x.category} by ${format(x.cut)} to ${format(x.budget)}.`).join(' ')} ${a.remaining?format(a.remaining)+' is beyond the suggested cuts. ':''}This caps each cut at 20% and leaves your plan unchanged.`
  }
  if(!cat&&task!=='category')return 'Try “Why was Social up?”, “Where can I save $150?”, “How did I do last week?” or “How much can I spend until payday?”';
  if(!d.rows.length)return `${label} · No recorded expenses for ${cat||'this month'}. Check your statement coverage.`;
  if(period===month)onFocus('change');
  const biggest=d.rows.filter(t=>t.amount>0).sort((a,b)=>b.amount-a.amount)[0];
  const lead=d.drivers[0],n=d.months.length;
  const effects=Shifts.split(d.rows,d.priorRows,n);
  const parts=[['purchase count',effects.frequencyEffect],['purchase size',effects.ticketEffect],['refunds',effects.refundEffect]];
  const why=n&&parts.some(([,value])=>value)?'The change breaks down into '+new Intl.ListFormat('en-CA').format(parts.filter(([,value])=>value).map(([key,value])=>delta(value,true)+' from '+key))+'. ':'';
  return `${label} · ${cat||'All expenses'} came to ${format(d.current)} after refunds. ${n?`That’s ${delta(d.delta,true)} versus the ${format(d.average)} average over ${n} prior recorded ${n===1?'month':'months'}. `:''}${why}${n&&lead?.delta>0?esc(lead.name)+' contributed the largest increase at '+delta(lead.delta,true)+'. ':''}${biggest?'The largest purchase was '+format(biggest.amount)+' at '+esc(Drivers.merchant(biggest.description))+' on '+dateLabel(biggest.date)+'. ':''}${period===month?btn('detail','Review purchases','','link',cat||''):''}`
 }
 function isoEnd(m){return new Date(Date.parse(add(m,1)+'-01')-86400000).toISOString().slice(0,10)}
 function attach(){
  const form=$('#askCove');
  if(!form)return;
  form.onsubmit=e=>{
   e.preventDefault();
   const out=$('#askAnswer');
   const text=$('#askText').value;
   const result=answer(text,(tab,target)=>tab==='save'?Advisor.setTarget(target):Advisor.choose(tab));
   out.innerHTML=result;
   out.hidden=false
  }
 }
 globalThis.Questions={box,attach,answer,intent};
})();
