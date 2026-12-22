// A temporary budget and repayment target, separate from recurring budgets and the Debt slider.
(() => {
 'use strict';
 const groups=['Housing','Bills','Groceries','Transport','Health','Other','Dining','Social','Shopping','Travel','Education'];
 const name=k=>k==='Other'?'Entertainment & other':k;
 const group=k=>k==='Entertainment'?'Other':k;
 const cents=n=>Math.round(n*100), cash=n=>money(n/100,true);
 const sumOf=(items,value)=>items.reduce((total,item)=>total+value(item),0);
 const limit=p=>sumOf(groups,k=>cents(p.caps[k]));
 const monthOK=m=>typeof m==='string'&&/^(19|20|21)\d\d-(0[1-9]|1[0-2])$/.test(m);
 const amount=v=>Number.isFinite(v)&&v>=0&&v<=1e7&&cents(v)/100===v;

 function validate(p){
  if(p===undefined||p===null)return null;
  if(!monthOK(p.start)||!monthOK(p.end)||p.end<p.start||p.end>Forecast.monthAdd(p.start,11))
   throw Error('Choose one to twelve consecutive months.');
  if(![p.income,p.bonus,p.usual,...groups.map(k=>p.caps?.[k])].every(amount))
   throw Error('Use non-negative amounts in dollars and cents for every limit.');
  const caps=Object.fromEntries(groups.map(k=>[k,p.caps[k]]));
  if(!limit({caps})||!p.income||!p.usual)throw Error('Enter take-home pay, usual spending and at least one positive limit.');
  return {start:p.start,end:p.end,income:p.income,bonus:p.bonus,usual:p.usual,caps};
 }

 // Interest is already in debt service. Keep bank fees, subscriptions and other bills.
 const interest=t=>t.category==='Bills'&&/^(?:(?:retail|purchase|cash advance|(?:student )?line of credit) )?interest(?: charge)?$/i.test(t.description.trim());
 function read(p,transactions,asOf,held=[]){
  const rows=[];
  for(let m=p.start;m<=p.end;m=Forecast.monthAdd(m,1)){
   rows.push({m,net:0,interest:0,last:'',pending:0,breaches:[],spent:Object.fromEntries(groups.map(k=>[k,0]))});
  }
  const byMonth=new Map(rows.map(r=>[r.m,r]));
  for(const t of transactions){
   const row=byMonth.get(t.date.slice(0,7));
   if(!row||t.date>asOf||!expenses.includes(t.category))continue;
   const n=cents(t.amount),k=group(t.category);
   if(interest(t)){row.interest+=n;continue}
   if(t.date>row.last)row.last=t.date;
   row.spent[k]+=n;row.net+=n;
   // A refund reduces net spending, but never erases a purchase on a no-spend day.
   if(n>0&&!p.caps[k])row.breaches.push(t);
  }
  for(const {row:t} of held){
   const r=byMonth.get(t.date.slice(0,7));
   if(r&&t.date<=asOf)r.pending++;
  }
  for(const r of rows)r.over=groups.filter(k=>p.caps[k]>0&&r.spent[k]>cents(p.caps[k]));
  return rows;
 }

 // Use the same net expenses and shared categories everywhere the monthly limit appears.
 function forMonth(s,m,day){
  const p=s.freeze;
  if(!p||m<p.start||m>p.end)return null;
  const [row]=read({...p,start:m,end:m},s.transactions,day,s.inbox?.held);
  const limits=Object.fromEntries(groups.map(k=>[k,{limit:p.caps[k]}]));
  const model=Checkin.balances(row.spent,limits,true);
  return {...model,row,limit:limit(p)/100,spend:row.net/100,set:true,
    item:k=>model.items.find(i=>i.name===group(k))};
 }

 function budgetPage(b){
  const fmt=n=>hidden?'••••':money(n,true);
  return `<section class="section freeze"><div class="row"><h2>Spending freeze · ${mName(month,true)}</h2>${btn('nav','View tracker','Habits','link','Habits')}</div>
   <div class="stats">${stat('Spent',fmt(b.spend))}${stat('Budget',fmt(b.limit))}${stat(b.left<0?'Over budget':'Remaining',fmt(Math.abs(b.left)),b.left<0?'bad':'')}</div>
   ${hidden?'':ledger(b.row,state.freeze)}
   <p>These limits replace your regular budget and rollovers for this month. Debt interest is tracked separately.</p>
   <div class="row">${btn('detail','Explore all spending','','link')}${btn('budgets','Edit regular budgets','','link')}</div></section>`;
 }

 // Anchor the target to pre-plan history. A later entry must not reapply a past bonus.
 function targets(p,accounts){
  const debt=accounts.filter(a=>['card','loan','credit'].includes(a.kind));
  const opening=debt.map(a=>({...a,balances:a.balances.filter(b=>b.date.slice(0,7)<p.start)}));
  if(!opening.length||opening.some(a=>!a.balances.length))return null;
  const d=Path.owed({wealth:{accounts:opening}});
  if(!d.ready.length||d.missing.length)return null;
  const base=sumOf(d.ready,x=>x.pay),monthly=cents(p.income)-limit(p),after=cents(p.income)-cents(p.usual);
  if(monthly<base)return null;
  const result=Path.run(d.ready,{monthlyExtra:i=>
   (Forecast.monthAdd(p.start,i-1)<=p.end?monthly:Math.max(base,after))-base+(i===1?cents(p.bonus):0)});
  if(after<base&&(!result.done||Forecast.monthAdd(p.start,result.months-1)>p.end))return null;
  const cards=result.debts.filter(t=>d.ready.some(x=>x.id===t.id&&x.kind==='card'));
  const cardEnd=cards.length&&cards.every(t=>t.month)?Math.max(...cards.map(t=>t.month)):0;
  const usual=after>=base&&after<monthly?Path.run(d.ready,{monthlyExtra:i=>after-base+(i===1?cents(p.bonus):0)}):null;
  const usualCards=usual?.debts.filter(t=>cards.some(c=>c.id===t.id));
  return {points:result.points,cardEnd,end:result.done?result.months:0,interest:result.done?result.interest:null,
   usualCardEnd:usualCards?.length&&usualCards.every(t=>t.month)?Math.max(...usualCards.map(t=>t.month)):0,
   saved:usual?.done&&result.done?usual.interest-result.interest:null};
 }

 function context(){
  const p=state.freeze,rows=read(p,state.transactions,today,state.inbox.held);
  const r=rows.find(x=>x.m===current)||(current<p.start?rows[0]:rows.at(-1));
  return {p,rows,r};
 }
 const status=(r,cap)=>r.net>cap?'Over budget':r.breaches.length?'Off-plan spending':r.over.length?r.over.map(name).join(', ')+' over limit':r.pending?'Review needed':!r.last?'No expenses yet':'Within recorded limits';
 const range=p=>mName(p.start,true)+(p.start===p.end?'':' – '+mName(p.end,true));
 function summary(){
  const p=state.freeze;
  if(!p||hidden||current>p.end)return '';
  const {r}=context(),cap=limit(p),before=current<p.start;
  const main=before?'Starts '+mName(p.start,true):status(r,cap);
  const sub=before?cash(cap)+' monthly limit · '+cash(cents(p.income)-cap)+' monthly debt target':
    (r.last?cash(r.net)+' of '+cash(cap)+' · '+r.breaches.length+' off-plan purchase'+(r.breaches.length===1?'':'s'):'No posted spending yet')+
    (r.pending?' · '+r.pending+' to review':'');
  return btn('nav',badge('Habits')+'<span class="grow"><strong>Spending freeze · '+main+'</strong><small>'+sub+'</small></span>'+ic('right'),'','plain freezeSummary','Habits');
 }
 function ledger(r,p){
  const items=groups.map(k=>{
   const cap=cents(p.caps[k]),spent=r.spent[k],left=cap-spent;
   const count=r.breaches.filter(t=>t.category===k||(k==='Other'&&t.category==='Entertainment')).length;
   const label=cap?cash(Math.abs(left))+(left<0?' over':' left'):count?count+' off plan':'No spend';
   return '<div class="freezeLine"><div class="row"><b>'+name(k)+'</b><span class="'+(left<0||count?'bad':'')+'">'+label+'</span></div>'+
    bar(cap?100*spent/cap:count?100:0,left<0||count?'#b4532f':'var(--gilt)')+
    '<small>'+cash(spent)+' of '+cash(cap)+'</small></div>';
  });
  return '<div class="freezeLimits">'+items.join('')+'</div>';
 }
 function view(){
  if(hidden)return '<p class="notice">Show amounts on Overview to see the spending freeze.</p>';
  if(!state.freeze)return '<section class="section freeze"><div class="row"><h2>Spending freeze</h2>'+btn('freezeEdit','Set up freeze','plus','primary')+'</div><p>Pick a date range and monthly limits. Set a category to zero to flag every purchase.</p></section>';
  const {p,r,rows}=context(),cap=limit(p),before=current<p.start,done=current>p.end;
  const diff=cents(p.usual)-cap,monthly=cents(p.income)-cap;
  const plan=targets(p,state.wealth.accounts),target=i=>mName(add(p.start,i-1),true);
  const last=Path.owed().all,period=done?'Finished':before?'Upcoming':mName(current,true);
  const goal=plan?'<div class="freezeGoal"><b>Payoff target</b><strong>'+
   (plan.cardEnd?'Cards '+target(plan.cardEnd)+' · ':'')+(plan.end?'All '+target(plan.end):'Beyond 50 years')+'</strong>'+
   (plan.interest!==null?'<small>'+cash(plan.interest)+' estimated interest'+(plan.saved!==null?' · '+cash(plan.saved)+' less than usual':'')+'</small>':'')+'</div>':'';
  const timeline=rows.map((x,i)=>{
   const point=plan?.points[Math.min(i+1,plan.points.length-1)];
   const report=x.m>current?'Upcoming':status(x,cap);
   return '<div class="freezeMonth"><b>'+mName(x.m,true)+'</b><span>'+(x.last?cash(x.net)+' spent':'—')+
    '</span><span>'+report+'</span>'+(plan?'<small>Target balance '+cash(point)+'</small>':'')+'</div>';
  }).join('');
  const breaches=rows.flatMap(x=>x.breaches).sort((a,b)=>b.date.localeCompare(a.date));
  const pending=sumOf(rows,x=>x.pending);
  return `<section class="section freeze">
   <div class="row"><div><h2>Spending freeze</h2><small>${range(p)} · ${period}</small></div>${btn('freezeEdit','Edit freeze','edit','pill')}</div>
   <div class="freezeGoals">
    <div><b>Monthly spending limit</b><strong>${cash(cap)}</strong><small>${diff>=0?cash(diff)+' below':cash(-diff)+' above'} usual · ${cash(Math.abs(diff)*rows.length)} ${diff>=0?'potential savings':'additional spending'} over the plan</small></div>
    <div><b>Monthly debt target</b><strong>${monthly>=0?cash(monthly):'Budget shortfall'}</strong><small>${cash(cents(p.income))} take-home · ${cash(cents(p.bonus))} extra in ${mName(p.start,true)}</small></div>${goal}
   </div>
   ${plan?.usualCardEnd&&plan.cardEnd&&plan.usualCardEnd>plan.cardEnd?'<p>At '+cash(cents(p.usual))+' monthly spending with the same bonus, cards would clear in '+target(plan.usualCardEnd)+'. The freeze moves that up to '+target(plan.cardEnd)+'.</p>':''}
   <div class="row"><h3>${mName(r.m)} · ${before?'Planned limits':status(r,cap)}</h3>
   ${r.last?'<b>'+cash(Math.abs(cap-r.net))+(r.net>cap?' over':' left')+'</b>':''}</div>
   <p>${r.last?'Recorded through '+dateLabel(r.last)+' · '+cash(r.net)+' spent. ':''}Missing entries can change totals. ${pending?btn('nav',pending+' inbox items excluded · Review','','link','Inbox'):''}</p>
   ${ledger(r,p)}
   ${breaches.length?`<details open><summary>${breaches.length} purchase${breaches.length===1?'':'s'} in zero-limit categories</summary>${breaches.slice(0,30).map(t=>btn('edit','<span class="grow">'+esc(t.description)+'<small>'+dateLabel(t.date)+' · '+t.category+'</small></span>'+cash(cents(t.amount)),'','plain freezeEntry',t.id)).join('')}${breaches.length>30?link('See all transactions','Transactions'):''}</details>`:''}
   <h3>Month by month</h3>${timeline}
   ${last.length?`<p>Latest recorded debt <b>${cash(sumOf(last,x=>x.cents))}</b> · Oldest balance ${dateLabel(last.map(x=>x.date).sort()[0])} · ${link('Update balances','Wealth')}</p>`:''}
   <details><summary>How tracking works</summary><p>Only recorded expenses count. Refunds reduce spending but leave zero-limit purchases visible. Transfers and recognized debt interest are excluded. This month excludes ${cash(r.interest)} of interest. The regular budget, goals and Debt slider stay separate.</p>
    <p>${plan?'Month-end targets use balances before the start month, saved rates and payments, then highest rate first. After the freeze, spending returns to '+cash(cents(p.usual))+' per month.':'To see payoff dates, record starting balances before the first month, set rates and payments, and cover those payments both during and after the freeze.'} Assumes no new borrowing or fees. Log actual payments in Debt. No money moves.</p></details>
  </section>`;
 }
 function edit(p){
  const start=add(current,1);
  const caps=p?.caps||{...state.budgets,Other:(state.budgets.Other||0)+(state.budgets.Entertainment||0)};
  const body=`<p>Track temporary limits without changing your regular budget. Use 0 for no spending. All amounts are CAD.</p>
    <label>Load freeze settings (optional)<input type="file" accept=".json" id="freezeFile"></label>
    <div class="fields">${field('start','First month',p?.start||start,'month')}${field('end','Last month',p?.end||add(start,3),'month')}
    ${num('income','Monthly take-home',p?.income??0)}${num('bonus','First month net bonus',p?.bonus??0)}
    ${num('usual','Usual spending after freeze',p?.usual??limit({caps})/100)}</div>
    <h3>Monthly limits</h3><div class="fields">${groups.map(k=>num(k,name(k),caps[k])).join('')}</div>
    <p id="freezePreview" aria-live="polite"></p>
    ${submit('Save freeze',state.freeze?btn('freezeRemove','Remove freeze','','link'):'')}`;
  const parse=v=>validate({start:v.start,end:v.end,income:+v.income,bonus:+v.bonus,usual:+v.usual,caps:Object.fromEntries(groups.map(k=>[k,+v[k]]))});
  modal('Spending freeze',body,v=>{
   state.freeze=parse(v);
   save('Spending freeze saved');
  },true);
  const form=dialog.querySelector('form'),input=form.querySelector('#freezeFile'),preview=form.querySelector('#freezePreview');
  function refresh(){
   try{
    const next=parse(Object.fromEntries(new FormData(form)));
    const gap=cents(next.income)-limit(next);
    preview.textContent=cash(limit(next))+' spending · '+cash(Math.abs(gap))+(gap<0?' short each month':' available monthly for debt');
   }catch{preview.textContent='Check the months and amounts.'}
  }
  form.addEventListener('input',refresh);refresh();
  input.onchange=async()=>{
   const file=input.files[0];if(!file)return;
   const error=form.querySelector('.error');
   try{
    if(file.size>8192)throw Error();
    const data=JSON.parse(await file.text());
    if(data?.type!=='fiorino-freeze-v1'||!data.plan)throw Error();
    const settings=validate(data.plan);
    if(input.isConnected&&file===input.files[0])edit(settings);
   }catch{error.textContent='Choose a valid Fiorino freeze settings file. No settings were applied.'}
  };
 }
 function act(action){
  if(demo)return;
  if(action==='freezeEdit')edit(state.freeze);
  if(action==='freezeRemove')modal('Remove spending freeze?',`<p>Your regular budgets, balances and transactions will stay unchanged.</p>${submit('Remove freeze',btn('close','Cancel'))}`,()=>{
   state.freeze=null;save('Spending freeze removed');
  });
 }
 globalThis.Freeze={blank:()=>null,validate,read,targets,view,summary,act,forMonth,budgetPage,name,group};
})();
