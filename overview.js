(() => {
 'use strict';
 function head(actions){
  const c=CheckView.cover();
  const status=month===current&&c.last?`Through ${dateLabel(c.last)}${c.partial?' · Partial month':''}`:
    !c.last?'No expenses recorded':c.partial?'Partial records':'Recorded activity';
  return `<div class="deskHead">
    <div class="deskName"><h1>Overview</h1>${calendar()}</div>
    <div class="inline homeActions">${iconBtn('deskEdit','adjust','Customize overview')}${actions}</div>
   </div><div class="deskMeta">
   ${btn('coverage',`${ic('Income',16)} ${accounts().length} accounts · ${state.transactions.length.toLocaleString('en-CA')} records`,'','link')}
   ${btn('auditOpen',`${c.partial?'<i class="amberDot"></i>':''}${status}${ic('right',13)}`,'','link')}
   ${c.partial&&c.total>1?`<small>${c.active} of ${c.total} accounts with spending activity</small>`:''}<span id="dailyStatus">${Daily.status()}</span>
   </div>`;
 }
 // A plain daily share of what is left. It is not a forecast.
 function perDay(b){
  if(hidden||month!==current||b.left<=0)return '';
  const days=new Date(Date.UTC(+month.slice(0,4),+month.slice(5),0)).getUTCDate()-Number(today.slice(8))+1;
  return `<div class="deskPace"><b>${money(Math.floor(b.left/days))} a day</b> ${days===1?'for today':`for the ${days} days left`}</div>`
 }
 function budget(b){
  const fmt=n=>hidden?'••••':money(n,true);
  const limits=Rolls.forMonth(state,month,current);
  const rows=monthRows(month);
  const items=expenses.map(k=>({name:k,value:sum(rows.filter(t=>t.category===k)),...limits[k]}))
   .filter(i=>i.value!==0).sort((a,b)=>b.value-a.value);
  const pct=b.limit?Math.max(0,Math.round(100*b.spend/b.limit)):b.spend>0?100:0;
  return `<section class="deskBudget">
   <div class="deskArt">
    <div class="deskBalance"><span>${!b.set?'Recorded spending':b.left<0?'Over budget':'Budget left'}</span>
    <strong>${fmt(b.set?Math.abs(b.left):b.spend)}</strong></div>
    ${b.set?`${hidden?'':bar(pct,b.left<0?'#ffb48d':'#f9dea5')}<div class="row"><span>${fmt(b.spend)} spent</span><span>${fmt(b.limit)} budget</span></div>${perDay(b)}`:
       btn('builderOpen','Build me a budget','plus','pill')}
   </div>
   <div class="deskTopCats">
    <div class="row"><h2>Top categories</h2>${link('All budgets','Budgets')}</div>
    ${hidden?empty('Amounts hidden'):items.slice(0,6).map(({name,value,limit,base})=>{
     const over=base>0&&value>limit;
     return btn('detail',`${badge(name)}<span class="grow"><b>${name}</b>
       ${base?bar(limit?value*100/limit:value>0?100:0,over?'#b96136':color[name]):'<small>No limit</small>'}</span>
       <span class="deskMoney"><b>${fmt(value)}</b>${base?`<small class="${over?'ciWarn':''}">${fmt(Math.abs(limit-value))} ${over?'over':'left'}</small>`:''}</span>
       ${ic('right',14)}`,'','plain deskCat',name)
    }).join('')||empty('Your categories will appear here as you record purchases.')}
   </div></section>`;
 }
 function layout(t,chart,monthly){
  const s=state.deals;
  const sections={
   focus:()=>`<div class="focusPair">${Habits.teaser()}${Path.teaser()}</div>`,
   offers:()=>DealView.teaser(),
   progress:()=>`<div class="deskPair">${Progress.goalList(true)}${Progress.panel()}</div>`,
   rewards:()=>RewardView.teaser(),
   recent:()=>`<section class="deskRecent"><div class="row"><h2>Recent transactions</h2>${link('View all','Transactions')}</div>${table(t.rows,5)}</section>`,
   cash:()=>`<div class="deskPair">${monthly(t)}${chartPanel(range,true)}</div>`,
   planning:()=>`<div class="deskGrid">${Payday.summary()}${Weekly.summary()}${Wealth.summary()}${BillWatch.summary()}</div>`,
   changes:()=>`${donut(t)}${changesCard()}`,
   checks:()=>checkPanel()
  };
  const order=[s.first,...Object.keys(sections).filter(k=>k!==s.first)];
  return `${month===current?Freeze.summary():''}<div class="deskPair deskPrimary"><div class="spendColumn">${chart()}</div>${Audit.budget()}</div>
    ${!hidden&&month===current?FlowView.tasks()+Guardrails.banner():''}${CheckView.strip()}${hidden?'':
      `<div class="deskSections">${order.filter(k=>!s.hidden.includes(k)).map(k=>sections[k]()).join('')}</div>`}
    <div class="deskCustom">${btn('deskEdit','Customize overview','adjust')}</div>`;
 }
 function customize(){
  const s=state.deals;
  modal('Customize overview',`<p>Your spending and budget stay at the top. Pick what you want to see below them.</p>
    <label>Show first${select('first',Object.entries(Deals.blocks),s.first,'Show first')}</label>
    <div class="deskPrefs">${Object.entries(Deals.blocks).map(([id,name])=>`<label class="check"><input type="checkbox" name="${id}" ${s.hidden.includes(id)?'':'checked'}>${name}</label>`).join('')}</div>
    ${submit('Apply',btn('deskDefault','Restore defaults','','link'))}`,v=>{
      const hidden=Object.keys(Deals.blocks).filter(k=>v[k]!=='on');
      const first=hidden.includes(v.first)?Object.keys(Deals.blocks).find(k=>!hidden.includes(k))||'focus':v.first;
      state.deals=Deals.validate({...s,first,hidden});save('Overview updated')
    });
  const first=dialog.querySelector('#first');
  first.onchange=()=>{dialog.querySelector('input[name="'+first.value+'"]').checked=true};
 }
 function act(a){
  if(a==='deskEdit')customize();
  if(a==='deskDefault'){
   state.deals.hidden=[];state.deals.first='focus';save('Overview reset')
  }
 }
 globalThis.Desk={head,budget,layout,act};
})();
