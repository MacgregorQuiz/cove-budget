// A starting budget from what was really spent. It proposes and explains. Nothing changes until it's applied.
(() => {
 'use strict';
 const WANTS={Dining:1,Social:1,Shopping:1,Entertainment:.4,Travel:.4};
 const LEVELS={gentle:['Gentle','A small nudge',.1],steady:['Steady','A real change you can keep',.25],focused:['Focused','For clearing debt fast',.4]};
 const cents=n=>Math.round(n*100),up=n=>Math.ceil(n/5-1e-9)*5,near=n=>Math.round(n/5)*5;
 let level='steady',data=null,touched=false,before=null;
 // Up to three finished months. The first month on file is skipped when it starts part-way through.
 function read(s,m){
  const rows=s.transactions.filter(t=>t.date<m),spend=rows.filter(t=>expenses.includes(t.category)),start=spend.reduce((a,t)=>t.date<a?t.date:a,'9999');
  let months=[1,2,3].map(n=>Forecast.monthAdd(m,-n)).filter(x=>spend.some(t=>t.date.startsWith(x)));
  if(months.length>1&&+start.slice(8)>7)months=months.filter(x=>!start.startsWith(x));
  const mean=list=>months.length?Math.max(0,list.filter(t=>months.includes(t.date.slice(0,7))).reduce((n,t)=>n+cents(t.amount),0)/months.length/100):0;
  const usual=Object.fromEntries(expenses.map(c=>[c,mean(spend.filter(t=>t.category===c))]));
  // Rent can be paid outside the imported accounts, so keep a higher planned amount.
  usual.Housing=Math.max(usual.Housing,s.budgets.Housing||0);
  const paid=months.filter(x=>rows.some(t=>t.category==='Income'&&t.date.startsWith(x))).length;
  const recorded=paid>1?-rows.filter(t=>t.category==='Income'&&months.includes(t.date.slice(0,7))).reduce((n,t)=>n+cents(t.amount),0)/paid/100:0;
  return {months,usual,amazon:mean(spend.filter(t=>Habits.kind(t)==='amazon')),income:Math.round(recorded>0?recorded:s.salary*s.rate/1200),recorded:recorded>0};
 }
 function suggest(usual,how){
  const cut=LEVELS[how][2];
  return Object.fromEntries(Object.entries(usual).map(([c,v])=>[c,WANTS[c]?near(v*(1-cut*WANTS[c])):up(v)]));
 }
 const commitments=()=>{const d=Path.owed();return {debts:d.live.length,mins:d.live.reduce((n,x)=>n+x.pay,0)/100,
  goals:state.goals.filter(g=>!g.target||g.saved<g.target).reduce((n,g)=>n+g.monthly,0),funds:project(1)[0].funds||0}};
 function card(){
  const set=expenses.some(k=>state.budgets[k]>0);
  return `<button type="button" class="plain builderCard" data-act="builderOpen" data-val="">${Florence.coin}<span class="grow"><strong>${set?'Rebuild my budget from what I really spend':'Build me a budget'}</strong><small>Uses your last few months, trims eating out, drinks and shopping, and sends the difference to your debt or savings.</small></span>${ic('arrow',18)}</button>`;
 }
 function sums(){
  const form=dialog.querySelector('form'),v=k=>Math.max(0,+form.elements[k].value||0),c=data.fixed;
  const needs=expenses.filter(k=>!WANTS[k]).reduce((n,k)=>n+v('b_'+k),0),wants=expenses.filter(k=>WANTS[k]).reduce((n,k)=>n+v('b_'+k),0);
  const freed=Math.max(0,expenses.filter(k=>WANTS[k]).reduce((n,k)=>n+data.usual[k],0)-wants),fixed=c.mins+c.goals+c.funds,room=v('income')-needs-wants-fixed;
  return {form,income:v('income'),needs,wants,freed,fixed,room};
 }
 function update(){
  const s=sums();
  if(!touched)s.form.elements.extra.value=Math.max(0,Math.floor(Math.min(s.room,Math.max(s.freed,s.room/2))/10)*10);
  const extra=Math.max(0,+s.form.elements.extra.value||0),left=s.room-extra,total=Math.max(1,s.income,s.needs+s.wants+s.fixed+extra);
  const parts=[['Needs',s.needs,'#2f4f9c'],['Wants',s.wants,'#8b4a9c'],[data.fixed.debts?'Minimums and goals':'Goals and annual bills',s.fixed,'#0d9590'],[data.fixed.debts?'Extra to debt':'Extra to invest',extra,'#cf9524'],['Unplanned',Math.max(0,left),'#d8cbb4']].filter(p=>p[1]>0);
  const win=data.fixed.debts?Path.sooner(extra-state.path.extra):null;
  $('#builderSum').innerHTML=`<div class="builderBar" aria-hidden="true">${parts.map(([,n,c])=>`<i style="width:${n/total*100}%;background:${c}"></i>`).join('')}</div>
   <div class="builderKey">${parts.map(([l,n,c])=>`<span><i style="background:${c}"></i>${l}<b>${money(n)}</b></span>`).join('')}</div>
   <p class="${left<0?'bad':''}">${left<0?`This is ${money(-left)} more than you bring home. ${extra?'Trim a want or lower the extra.':data.fixed.goals?data.fixed.debts?'Trim a want, or slow a goal down while you clear your debt.':'Trim a want or slow a goal down.':'Trim a want or two.'}`:`${s.freed>=5?`You’d keep about <b>${money(near(s.freed))} a month</b> compared with what you usually spend.`:'This matches how you already spend.'}${win?.months>0?` Your debt would be gone <b>${Path.span(win.months)} sooner</b>.`:data.fixed.debts&&extra<state.path.extra?` That’s ${money(state.path.extra-extra)} a month less extra than your debt plan has now.`:''}`}</p>`;
 }
 function fill(){
  const next=suggest(data.usual,level),form=dialog.querySelector('form');
  for(const k of expenses)form.elements['b_'+k].value=next[k];
  dialog.querySelectorAll('[data-act=builderLevel]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.val===level));
  update();
 }
 function open(){
  data={...read(state,current),fixed:commitments()};touched=false;
  if(!data.months.length)return modal('Build me a budget',`<p>This works from at least one finished month of spending. Import a statement and come back.</p><div class="actions">${btn('import','Import a statement','upload','primary')}</div>`);
  const line=k=>`<label class="builderLine"><span>${badge(k)}<span><strong>${k}</strong><small>Usually ${money(data.usual[k])}</small></span></span><input type="number" name="b_${k}" min="0" max="9999999" step="any" inputmode="decimal" aria-label="${k} monthly budget" required></label>`;
  const used=expenses.filter(k=>data.usual[k]>=1||state.budgets[k]>0),rest=expenses.filter(k=>!used.includes(k)),f=data.fixed;
  modal('Your budget, built from real life',`<p>Based on ${data.months.length===1?mName(data.months[0]):`${mName(data.months.at(-1),true)} to ${mName(data.months[0],true)}`}. Needs stay where they are. The trims land on eating out, drinks and shopping.</p>
   <div class="builderLevels" role="group" aria-label="How much to trim">${Object.entries(LEVELS).map(([k,[n,d,c]])=>`<button type="button" data-act="builderLevel" data-val="${k}"><strong>${n}</strong><small>${d}</small><b>−${c*100}%</b></button>`).join('')}</div>
   ${field('income','Monthly take-home (CAD)',data.income||'','number','min="0" inputmode="decimal" required')}
   <small>${data.recorded?'The average of your recorded pay.':data.income?'Estimated from your salary.':'What lands in your account in a normal month.'}</small>
   <h3>Needs</h3>${used.filter(k=>!WANTS[k]).map(line).join('')}<h3>Wants</h3>${used.filter(k=>WANTS[k]).map(line).join('')}
   ${rest.length?`<details><summary>Not used lately</summary>${rest.map(line).join('')}</details>`:''}
   <h3>Your future</h3>${f.mins+f.goals+f.funds?`<div class="builderFixed">${[['Minimum debt payments',f.mins],['Goals',f.goals],['Annual bills',f.funds]].filter(x=>x[1]).map(([l,n])=>`<div class="row"><span>${l}</span><b>${money(n)}</b></div>`).join('')}</div>`:''}
   ${field('extra',f.debts?'Extra toward debt each month':'Extra to invest each month','','number','min="0" inputmode="decimal" required')}
   <label class="check"><input type="checkbox" name="caps" checked> Set matching caps for eating out, drinks and Amazon</label>
   <div id="builderSum" aria-live="polite"></div>${submit('Use this budget',btn('close','Not now'))}`,v=>{
    const next=Object.fromEntries(expenses.map(k=>[k,cents(+v['b_'+k])/100])),extra=cents(+v.extra)/100;
    if([...Object.values(next),extra].some(n=>!Number.isFinite(n)||n<0)||extra>1e6)throw Error('Use zero or a positive amount for each line.');
    before=structuredClone({budgets:state.budgets,path:state.path,caps:state.habits.caps});
    const caps=v.caps==='on'?{dining:next.Dining,drinks:next.Social,amazon:data.amazon?Math.max(5,near(data.amazon*(1-LEVELS[level][2]))):0}:{...state.habits.caps};
    state.budgets=next;state.path=Path.validate({...state.path,extra});state.habits=Habits.validate({...state.habits,caps});
    save('Your new budget is set',false,{act:'builderUndo',label:'Undo'});
   },true);
  const form=dialog.querySelector('form');
  form.addEventListener?.('input',e=>{if(e.target.name==='extra')touched=true;update()});
  fill();
 }
 function act(a,v){
  if(a==='builderOpen')open();
  if(a==='builderLevel'&&LEVELS[v]){level=v;touched=false;fill()}
  if(a==='builderUndo'&&before){state.budgets=before.budgets;state.path=before.path;state.habits.caps=before.caps;before=null;save('Your earlier budget is back')}
 }
 globalThis.Builder={read,suggest,card,act};
})();
