// Local statement checks. Matching never deletes a row or combines two accounts.
(() => {
 'use strict';
 const cent=x=>Math.round(x*100), dollars=n=>n/100||0;
 const total=rows=>dollars(rows.reduce((n,r)=>n+cent(r.amount),0));
 const norm=x=>String(x).trim().replace(/\s+/g,' ').toLowerCase();
 const key=r=>JSON.stringify([norm(r.account),r.date,cent(r.amount),norm(r.description)]);
 function groups(rows){
  const out=new Map();
  for(const row of rows){const k=key(row);if(!out.has(k))out.set(k,[]);out.get(k).push(row)}
  return out
 }
 function repeats(rows){
  return [...groups(rows).values()].filter(g=>g.length>1&&g.some(r=>!r.separate))
   .sort((a,b)=>b[0].date.localeCompare(a[0].date))
 }
 function needsReview(r){return !!r.review||r.category==='Other'&&!r.confirmed}
 function summary(s,m,day){
  const limits=Rolls.forMonth(s,m,day.slice(0,7));
  const rows=s.transactions.filter(t=>t.date.startsWith(m)&&t.date<=day&&expenses.includes(t.category));
  const count=rows.length;
  const limit=Object.values(limits).reduce((t,l)=>t+cent(l.limit),0);
  const set=Object.values(limits).some(l=>l.base>0);
  const spend=total(rows),left=dollars(limit-cent(spend));
  const outside=total(rows.filter(t=>!limits[t.category]?.base));
  return {spend,limit:dollars(limit),set,left,outside,count,review:rows.filter(needsReview).length}
 }
 const periodEnd=(m,day)=>m===day.slice(0,7)?day:new Date(Date.UTC(+m.slice(0,4),+m.slice(5),0)).toISOString().slice(0,10);
 function coverage(rows,m,day){
  const cutoff=periodEnd(m,day);
  const by=new Map();
  for(const t of rows){
   if(t.date>day)continue;
   if(!by.has(t.account))by.set(t.account,{account:t.account,first:t.date,last:t.date,list:[]});
   const a=by.get(t.account);
   if(t.date>a.last)a.last=t.date;
   if(t.date<a.first)a.first=t.date;
   if(t.date.startsWith(m))a.list.push(t)
  }
  return [...by.values()].map(a=>({...a,late:a.first<=cutoff&&a.last<cutoff,net:total(a.list.filter(t=>expenses.includes(t.category)))}))
   .sort((a,b)=>a.last.localeCompare(b.last))
 }
 function budget(){
  const b=summary(state,month,today),c=coverage(state.transactions,month,today),partial=c.filter(a=>a.late).length;
  const fmt=n=>hidden?'••••':money(n,true);
  return `<section class="budgetLens">
   <div class="row lensTitle"><div class="inline"><h2>${mName(month)} budget</h2></div>${btn('nav','By category'+ic('arrow',15),'','link','Budgets')}</div>
   ${!b.set?`<p>Set monthly limits to see your remaining budget after purchases and refunds.</p>${btn('budgets','Set budgets','edit','primary')}`:`
   <div class="lensMetrics">
    <div><small>Monthly budget</small><b>${fmt(b.limit)}</b></div>
    <div><small>Spent after credits</small><b>${fmt(b.spend)}</b></div>
    <div class="lensBalance ${b.left<0?'higher':''}"><small>${b.left<0?'Over budget':'Budget left'}</small><b>${fmt(Math.abs(b.left))}</b></div>
   </div>
   ${hidden?'':bar(b.limit?100*b.spend/b.limit:b.spend>0?100:0,b.left<0?'#af5238':'#21624a')}
   <div class="row lensNote"><small>${partial?`Partial records · ${partial} of ${c.length} accounts have a last entry before ${dateLabel(periodEnd(month,today))}. Purchases may be missing.`:!b.count?'No expenses recorded in this month.':`${b.count} expense entries · Based on imports and manual entries.`}
    ${b.outside&&!hidden?fmt(b.outside)+' in categories with no limit included.':''} ${b.review?b.review+' expense labels to review.':''}</small>
    ${btn('auditOpen','Check records','info','link')}</div>`}
   </section>`
 }
 function welcome(locked){
  $('#header').innerHTML=`<div class="wrap head"><div class="brand inline"><img alt="" src="mark.svg">Cove</div></div>`;
  main.innerHTML=`<div class="welcomeWrap"><section class="welcome">
   <div class="welcomeIcon">${ic(locked?'lock':'Income',30)}</div>
   <h1>${locked?'Your plan is locked':'Open your budget'}</h1>
   <p>${locked?'Unlock the encrypted plan saved in this browser to see your own transactions and budgets.':'Select your Cove plan or encrypted backup on this device. If you saved your plan in another browser, open Cove there or use an exported backup.'}</p>
   <div class="welcomeOptions">${locked?btn('unlock','Unlock my plan','lock','primary'):''}${btn('open',locked?'Open another plan file':'Open plan file','upload',locked?'':'primary')}${locked&&previous()?btn('previous','Open previous encrypted plan','back','link'):''}${!locked?btn('import','Import statements','Transactions')+btn('fresh','Start an empty plan','plus','link'):''}</div>
   <small>${ic('info',15)} Cove uses files you import and entries you add. It does not sync live bank balances.</small>
   </section></div>`;
  $('footer').innerHTML=''
 }
 function across(rows){
  const buckets=new Map();
  for(const r of rows){
   if(!expenses.includes(r.category))continue;
   const k=JSON.stringify([r.date,cent(r.amount),norm(r.description)]);
   if(!buckets.has(k))buckets.set(k,[]);
   buckets.get(k).push(r)
  }
  return [...buckets.values()].filter(g=>new Set(g.map(t=>norm(t.account))).size>1)
 }
 let allYears=false;
 const scoped=()=>state.transactions.filter(t=>allYears||t.date.startsWith(month.slice(0,4)));
 function open(){
  const all=coverage(state.transactions,month,today),matches=repeats(scoped()),flagged=scoped().filter(needsReview);
  const rows=state.transactions.filter(t=>t.date<=today&&t.date.startsWith(month)),p=rows.filter(t=>expenses.includes(t.category));
  const positive=total(p.filter(t=>t.amount>0)),credits=-total(p.filter(t=>t.amount<0));
  const known=state.transactions.filter(t=>t.sourceLabel).length;
  modal('Check records',`<div class="auditIntro"><h3>${mName(month)}</h3>
   <div class="stats">${stat('Charges',money(positive,true))}${stat('Credits',money(credits,true))}${stat('Net spending',money(total(p),true))}</div>
   <p>${rows.length} recorded entries · ${rows.length-p.length} excluded from spending as transfers, income or investments. Dates below are the first and last entries available on this device. Pending or newer activity can be missing.</p></div>
   <div class="auditAccounts">${all.map(a=>btn('auditAccount',`<span class="grow"><strong>${esc(a.account)}</strong><small>${dateLabel(a.first)} – ${dateLabel(a.last)}${a.late?' · Check coverage':''}</small></span><span>${money(a.net,true)}<small>${a.list.length} this month</small></span>${ic('right',16)}`,'','plain auditLine',a.account)).join('')}</div>
   <div class="row"><h3 class="auditHeading">Review · ${allYears?'All dates':month.slice(0,4)}</h3>${btn('auditScope',allYears?'Show '+month.slice(0,4):'Show all dates','','link')}</div>
   ${btn('auditRepeats',`<span class="grow">Matching charges or credits<small>Same account, date, amount and label</small></span><b>${matches.length} groups</b>${ic('right',16)}`,'','plain auditLine')}
   ${btn('auditAcross',`<span class="grow">Similar charges across accounts<small>Same date, amount and label on different accounts</small></span><b>${across(scoped()).length} groups</b>${ic('right',16)}`,'','plain auditLine')}
   ${btn('auditFlags',`<span class="grow">Check categories<small>Uncertain merchants, deposits and transfers</small></span><b>${flagged.length} entries</b>${ic('right',16)}`,'','plain auditLine')}
   ${btn('auditExcluded',`<span class="grow">Excluded duplicates<small>All dates · Restore a previously excluded entry</small></span><b>${state.excluded.length}</b>${ic('right',16)}`,'','plain auditLine')}
   <div class="auditSource"><strong>Compare with a checked plan</strong><p>${known?known+' entries have source labels. ':''}Match a reconciled Cove file to the open plan on this device. Preview label updates without importing any new charges or changing your budgets.</p>
   ${btn('auditCompare','Compare file','upload','primary')}</div>${state.note?`<details><summary>Original import notes</summary><p>${esc(state.note)}</p></details>`:''}`,null,true)
 }
 function repeatView(){
  const matches=repeats(scoped());
  modal('Matching entries',`<p>These entries are counted separately until you exclude a confirmed duplicate. Two equal charges may be different purchases. Choose an entry to compare its labels.</p>${matches.map(g=>`<div class="auditPair"><div class="row"><strong>${esc(g[0].description)} · ${g.length} entries</strong>${btn('auditKeep','Keep all','tick','link',g[0].id)}</div>
   <small>${dateLabel(g[0].date)} · ${esc(g[0].account)}${g.every(t=>t.sourceLabel)?' · Source descriptions available':''}</small>
   ${g.map(t=>`<div class="auditLine">${btn('edit',esc(t.sourceLabel||t.description)+' · '+esc(t.category),'','plain grow',t.id)}<b>${money(t.amount,true)}</b>${btn('auditRemove','Exclude','','link',t.id)}</div>`).join('')}</div>`).join('')||empty('No unresolved exact matches across your accounts.')}<div class="actions">${btn('auditOpen','Back to records')}</div>`,null,true)
 }
 function excludedView(){
  modal('Excluded duplicates',`<p>These rows are outside your spending totals. You can restore them at any time.</p>${state.excluded.map(t=>`<div class="auditLine"><span class="grow">${esc(t.description)}<small>${esc(t.account)} · ${dateLabel(t.date)}</small></span><b>${money(t.amount,true)}</b>${btn('auditRestore','Restore','','link',t.id)}</div>`).join('')||empty('No excluded duplicates.')}${btn('auditOpen','Back to records','','link')}`,null,true)
 }
 function compareFile(local,incoming){
  const bank=groups(incoming),ours=groups(local),pairs=[],extras=[],missing=[],conflict=[];
  for(const [k,items] of ours){
   const possible=bank.get(k)||[];
   if(items.length!==possible.length||new Set(possible.map(r=>r.category)).size>1){
    if(possible.length)conflict.push(...items);
    if(items.length>possible.length)extras.push(...items.slice(possible.length));
    continue
   }
   for(let i=0;i<items.length;i++){
    const source=possible[i],target=items[i];
    if(source.sourceLabel){
     const update=target.category===source.priorCategory&&!target.confirmed&&source.category!==target.category;
     pairs.push({source,target,update})
    }
   }
  }
  for(const [k,g] of bank)missing.push(...g.slice(ours.get(k)?.length||0));
  return {pairs,extras,missing,conflict}
 }
 function apply(pairs){
  for(const {source,target,update} of pairs){
   target.sourceLabel=source.sourceLabel;delete target.imported;
   if(source.sourceDate)target.sourceDate=source.sourceDate;
   if(source.priorCategory&&!target.priorCategory)target.priorCategory=source.priorCategory;
   if(update){
    target.priorCategory=source.priorCategory;
    target.category=source.category;delete target.review
   }
   if(source.review&&!target.confirmed&&target.category===source.category)target.review=source.review
  }
 }
 function compareDialog(){
  modal('Compare a checked plan',`<p>Choose the reconciled JSON file. Cove compares account, merchant label, date and amount, including the number of repeated entries. It never adds, deletes or replaces transactions in this step.</p>
   <label>Checked Cove file<input type="file" name="file" accept=".json" required></label>${submit('Check matches')}`,async v=>{
    if(v.file.size>20000000)throw Error('Choose a file under 20 MB.');
    let data;
    try{data=validate(JSON.parse(await v.file.text()))}catch{throw Error('Choose a valid reconciled Cove JSON plan.')}
    const result=compareFile(state.transactions,data.transactions),{pairs,extras,missing,conflict}=result;
    if(!pairs.length)throw Error('No source labels could be matched. Make sure this file is for the same plan.');
    const edits=pairs.filter(p=>p.update);
    const details=(name,list)=>list.length?`<details><summary>${name} · ${list.length}</summary>${list.slice(0,100).map(t=>`<p>${dateLabel(t.date)} · ${esc(t.account)} · ${esc(t.description)} · ${money(t.amount,true)}</p>`).join('')}${list.length>100?'<small>Showing the first 100</small>':''}</details>`:'';
    modal('Review matches',`<p>${pairs.length} entries matched. Attach the statement labels and review flags. ${edits.length} category corrections are available. Manually confirmed labels and unmatched entries stay unchanged.</p>
     ${edits.map(({source,target})=>`<div class="auditLine"><span class="grow">${esc(source.description)}<small>${dateLabel(source.date)} · ${money(source.amount,true)}</small></span><b>${esc(target.category)} → ${esc(source.category)}</b></div>`).join('')}
     ${details('Only in this plan',extras)}${details('Only in checked file',missing)}${details('Ambiguous groups skipped',conflict)}
     ${submit('Apply matched labels',btn('close','Cancel'))}`,()=>{apply(pairs);save('Matched labels applied. No entries added.');open()},true)
   })
 }
 function move(s,id,restore){
  const [from,to]=restore?[s.excluded,s.transactions]:[s.transactions,s.excluded];
  const i=from.findIndex(r=>r.id===id);
  if(i===-1)return false;
  const t=from[i];
  if(!restore&&from.filter(o=>key(o)===key(t)).length<2)return false;
  delete t.separate;
  to.push(...from.splice(i,1));
  if(restore)for(const row of to)if(key(row)===key(t))delete row.separate;
  return true
 }
 function act(a,v){
  if(a==='auditOpen')return open();
  if(a==='auditScope'){allYears=!allYears;return open()}
  if(a==='auditFlags'){dialog.close();navigate('Transactions');period=allYears?'review':'yearReview';render();return}
  if(a==='auditAcross')return modal('Similar charges across accounts',`<p>These are recorded on different accounts. Check the source labels before making changes. Cove keeps the entries separate.</p>${across(scoped()).map(g=>`<div class="auditPair">${table(g)}</div>`).join('')||empty('No matching charges across accounts.')}${btn('auditOpen','Back to records','','link')}`,null,true);
  if(a==='auditRepeats')return repeatView();
  if(a==='auditExcluded')return excludedView();
  if(a==='auditCompare')return compareDialog();
  if(a==='auditAccount'){dialog.close();navigate('Transactions');account=v;render();return}
  if(a==='auditRestore'){if(move(state,v,true))save('Entry restored');return excludedView()}
  const t=state.transactions.find(r=>r.id===v);
  if(!t)return;
  if(a==='auditKeep'){
   for(const r of state.transactions)if(key(r)===key(t))r.separate=true;
   save('Kept as separate entries');return repeatView()
  }
  if(a==='auditRemove')modal('Exclude a duplicate?',`<p>${esc(t.description)} · ${esc(t.account)} · ${dateLabel(t.date)} · ${money(t.amount,true)}</p><p>Only exclude an entry if it was imported twice. You can restore it under Check records.</p>${submit('Exclude one entry',btn('close','Cancel'))}`,()=>{if(move(state,v,false))save('Excluded one entry');repeatView()})
 }
 globalThis.Audit={summary,across,coverage,needsReview,groups,repeats,move,compareFile,apply,welcome,budget,act};
})();
