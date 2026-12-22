// Progress is derived from goal balances and explicit weekly actions. No cash moves.
(() => {
 'use strict';
 const DAY=86400000, moneyInt=n=>Math.round(n*100), cash=n=>n/100;
 const plus=(d,n)=>new Date(Date.parse(d)+DAY*n).toISOString().slice(0,10);
 const monday=d=>plus(d,-((new Date(d).getUTCDay()+6)%7));
 const dates=d=>typeof d==='string'&&/^(19|20|21)\d\d-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&plus(d,0)===d;
 const amount=n=>Number.isFinite(n)&&n>0&&n<=9999999999&&cash(moneyInt(n))===n;
 const validId=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,90}$/.test(s);
 const allowed=new Set(['Housing','Social','Groceries','Dining','Shopping','Transport','Travel','Health','Bills','Entertainment','Education','Other']);
 const blank=()=>({pin:'',weeks:[],entries:[]});
 function validate(raw){
  if(raw===undefined)return blank();
  const check=v=>{if(!v)throw Error('Check your progress records and dates.')};
  check(raw&&(raw.pin===''||validId(raw.pin))&&Array.isArray(raw.weeks)&&Array.isArray(raw.entries)&&raw.weeks.length<=16000&&raw.entries.length<=50000);
  const seen=new Set();
  const weeks=raw.weeks.map(w=>{
   check(dates(w?.start)&&monday(w.start)===w.start&&!seen.has(w.start)&&typeof w.review==='boolean');
   check(w.limit===null||w.limit&&allowed.has(w.limit.category)&&amount(w.limit.amount));
   seen.add(w.start);
   return {start:w.start,review:w.review,limit:w.limit?{category:w.limit.category,amount:w.limit.amount}:null}
  });
  const entries=raw.entries.map(e=>{
   check(validId(e?.id)&&!seen.has(e.id)&&validId(e.goal)&&dates(e.date)&&amount(e.amount));
   seen.add(e.id);
   return {id:e.id,goal:e.goal,date:e.date,amount:e.amount}
  });
  return {pin:raw.pin,weeks,entries}
 }
 function demo(s,date){
  const start=monday(date);
  const weeks=Array.from({length:5},(_,i)=>({start:plus(start,-7*i),review:i>0,
   limit:i===4?null:{category:'Social',amount:175}}));
  return {pin:s.goals[0].id,weeks,entries:[{id:uid(),goal:s.goals[0].id,amount:80,date:plus(start,-6)}]}
 }
 function milestones(g){
  const total=Math.max(0,moneyInt(g.target)), saved=Math.max(0,moneyInt(g.saved));
  const marks=total?[1,2,3,4].map(i=>Math.ceil(total*i/4)):[];
  const count=marks.filter(n=>saved>=n).length;
  return {count,done:count===4,percent:total?Math.min(100,Math.floor(saved*100/total)):0,
   next:total&&count<4?(count+1)*25:null,gap:total&&count<4?cash(marks[count]-saved):0}
 }
 function score(s,date){
  const start=monday(date), p=s.progress||blank(), ids=new Set(s.goals.map(g=>g.id));
  const weeks=new Map(p.weeks.filter(w=>w.start<=start).map(w=>[w.start,w]));
  const currentWeek=weeks.get(start)||{start,review:false,limit:null};
  const logged=new Set(p.entries.filter(e=>e.date<=date&&ids.has(e.goal)).map(e=>monday(e.date)));
  const history=[...new Set([...weeks.keys(),...logged])].sort().reverse().map(d=>{
   const review=!!weeks.get(d)?.review,limit=!!weeks.get(d)?.limit,deposit=logged.has(d);
   return {date:d,review,limit,deposit,xp:(review?10:0)+(limit?10:0)+(deposit?20:0)}
  }).filter(h=>h.xp);
  let streak=0;
  for(let w=currentWeek.review?start:plus(start,-7);weeks.get(w)?.review;w=plus(w,-7))streak++;
  const historyXP=history.reduce((n,h)=>n+h.xp,0);
  const milestoneCount=s.goals.reduce((n,g)=>n+milestones(g).count,0);
  const basics=[['Set a goal',!!s.goals.length,'Goals'],['Set a category budget',Object.values(s.budgets).some(n=>n>0),'Budgets'],['Track a balance',!!s.wealth?.accounts?.length,'Wealth']];
  const base=basics.filter(b=>b[1]).length*10;
  const xp=historyXP+base+10*milestoneCount;
  return {start,currentWeek,streak,history,historyXP,milestoneCount,basics,base,xp,level:1+Math.floor(xp/100),remaining:100-xp%100,logged:logged.has(start)}
 }
 function focus(s,date){
  const start=monday(date),limit=s.progress.weeks.find(w=>w.start===start)?.limit;
  if(!limit)return null;
  const rows=s.transactions.filter(t=>t.date>=start&&t.date<=date&&t.category===limit.category);
  const spend=rows.reduce((a,r)=>a+moneyInt(r.amount),0);
  return {...limit,start,rows,spent:cash(spend),remaining:cash(moneyInt(limit.amount)-spend)}
 }
 function log(s,goal,value,date,id){
  const g=s.goals.find(o=>o.id===goal);
  if(!g||!amount(value)||!dates(date)||!validId(id)||s.progress.entries.some(e=>e.id===id))throw Error('Choose a goal and enter a positive amount in dollars and cents.');
  const next=moneyInt(g.saved)+moneyInt(value);
  if(next>999999999900||g.target>0&&next>moneyInt(g.target))throw Error('This exceeds your remaining goal. Adjust your target or enter a smaller amount.');
  s.progress.entries.push({id,goal,amount:value,date});g.saved=cash(next);
 }
 function undo(s,id){
  const e=s.progress.entries.find(x=>x.id===id),g=s.goals.find(x=>x.id===e?.goal);
  if(!e||!g||moneyInt(g.saved)<moneyInt(e.amount))throw Error('Check the current saved balance before reversing this entry.');
  g.saved=cash(moneyInt(g.saved)-moneyInt(e.amount));
  s.progress.entries=s.progress.entries.filter(x=>x.id!==id)
 }
 function forget(id){
  state.progress.entries=state.progress.entries.filter(x=>x.goal!==id);
  if(state.progress.pin===id)state.progress.pin=''
 }
 const status=()=>score(state,today);
 const stamp=()=>`<img class="xpMedal" src="medal.svg" alt="">`;
 const short=d=>new Date(d+'T12:00').toLocaleDateString('en-US',{month:'short',day:'numeric'});
 function levelChip(){
  const z=status();
  return btn('nav',stamp()+`<span>Level ${z.level}</span>`,'','plain rankLink','Progress')
 }
 function rank(z){
  return `<div class="rankFace">${stamp()}<span><strong>Level ${z.level}</strong>
   <small>${z.xp} XP earned</small></span></div>
   <div class="xpScale" role="progressbar" aria-label="Level ${z.level} points" aria-valuemin="0" aria-valuenow="${z.xp%100}" aria-valuemax="100"><i style="width:${z.xp%100}%"></i></div>
   <div class="row rankStat"><small>${z.remaining} XP to level ${z.level+1}</small><span>${ic('flame',15)}${z.streak?z.streak+'-week streak':'Start a streak'}</span></div>`
 }
 function missions(z){
  const q=focus(state,today);
  const list=[
   ['progressWeek',z.currentWeek.review?'Week reviewed':'Review last week',10,z.currentWeek.review,'calendar'],
   ['progressFocus',q?'Set '+esc(q.category)+' limit<small class="focusStatus'+(q.remaining<0?' higher':'')+'">'+money(Math.abs(q.remaining),true)+(q.remaining<0?' over':' left')+' this week</small>':'Set a weekly limit',10,!!q,'Budgets'],
   ['progressLog',z.logged?'Savings logged':'Log a contribution',20,z.logged,'Goals']
  ];
  return `<div class="row missionTitle"><h3>This week</h3><small>${list.filter(l=>l[3]).length} of 3</small></div>
   ${list.map(([a,name,xp,done,icon])=>btn(a,`<i>${ic(done?'tick':icon,16)}</i><span class="grow">${name}</span><small>${done?'Earned':'+'+xp+' XP'}</small>${ic('right',14)}`,'','plain mission'+(done?' achieved':''))).join('')}`
 }
 function panel(){
  const z=status();
  return `<section class="progressShell"><div class="row"><h2>Your progress</h2>${iconBtn('nav','right','Open progress','Progress')}</div>
   ${btn('nav',rank(z),'','plain rankOpen','Progress')}${missions(z)}</section>`
 }
 function goalList(compact=false){
  const s=state.progress,plan=project()[0];
  const sorted=state.goals.map((g,i)=>({g,a:plan.contributions[i].amount})).sort((a,b)=>Number(b.g.id===s.pin)-Number(a.g.id===s.pin));
  return `<section class="goalSheet"><div class="row"><h2>${compact?'Your goals':'Savings goals'}</h2>${compact?link('View all','Goals'):btn('progressLog','Log savings','plus','link')}</div>
  ${sorted.slice(0,compact?3:undefined).map(({g,a})=>{
   const m=milestones(g),pin=g.id===s.pin,type={travel:'Travel',investment:'Forecast',savings:'savings'}[g.type];
   const left=g.deadline?(+g.deadline.slice(0,4)-Number(current.slice(0,4)))*12+Number(g.deadline.slice(5,7))-Number(current.slice(5))+1:Infinity;
   const gap=left<=0?g.target-g.saved:g.monthly&&g.target&&g.deadline?g.target-g.saved-a-(left-1)*g.monthly:0;
   return `<div class="goalCard g-${g.type}">
    <div class="goalLine"><span class="goalPic">${ic(type,23)}</span>
    ${btn('goal',`<span class="row"><strong>${esc(g.name)} ${pin?ic('pin',13):''}</strong><b>${g.target?m.percent+'%':'Ongoing'}</b></span>
      ${g.target?`<span class="goalRail"><i style="width:${m.percent}%"></i></span>`:''}
      <span class="row"><small>${money(g.saved,true)}${g.target?' of '+money(g.target,!!(g.target%1)):' saved'}</small><small>${g.deadline?mName(g.deadline.slice(0,7),true):money(g.monthly,true)+'/mo'}</small></span>`,'','plain goalInfo',g.id)}
    ${m.done?`<span class="goalDone" title="Funded">${ic('tick',18)}</span>`:iconBtn('progressLog','plus','Log savings for '+g.name,g.id)}</div>
    ${compact?'':`<div class="goalNotes"><span>${m.done?'Fully funded':m.next?money(m.gap,true)+' to reach '+m.next+'%':'Ongoing investment'} · ${money(a,true)} left to contribute this month${gap>.005?' · '+money(gap,true)+' short at deadline':''}</span>
      <div class="inline">${btn('progressPin',pin?'Unpin':'Pin','pin','link',g.id)}${btn('goal','Edit','edit','link',g.id)}</div></div>`}
    </div>`
  }).join('')||`<div class="goalIntro"><p>Set a goal for an upcoming trip, an investment or a cash reserve. Start with what you’ve already saved.</p>${btn('goal','Add your first goal','plus','primary')}</div>`}</section>`
 }
 function history(){
  const entries=state.progress.entries.slice().reverse();
  return `<section class="section"><div class="row"><h2>Contribution log</h2>${btn('progressLog','Log savings','plus','link')}</div>
    <p>These entries update your saved amounts. They do not move money or create transactions.</p>
    ${entries.length?`<div class="progressHistory">${entries.map(e=>{
     const g=state.goals.find(g=>g.id===e.goal);
     return `<div class="historyLine"><span class="grow">${esc(g?.name||'Former goal')}<small>${dateLabel(e.date)}</small></span><b>${money(e.amount,true)}</b>${g?btn('progressUndo','Undo','','link',e.id):''}</div>`
    }).join('')}</div>`:empty('No contributions logged yet. Your starting balances stay in your goals.')}</section>`
 }
 function view(){
  const z=status(),days=Array.from({length:8},(_,i)=>plus(z.start,(i-7)*7)),f=focus(state,today);
  return `<div class="playGrid">${panel()}
   <section class="playReview"><div class="row"><h2>Weekly check-ins</h2><b>${z.streak} ${z.streak===1?'week':'weeks'}</b></div>
   <p>Review the last completed week to keep your streak. A missed week resets the streak. Your earned weekly points stay.</p>
   <div class="streakWeeks">${days.map(d=>{const checked=z.history.some(h=>h.date===d&&h.review);return `<span class="${checked?'checked':''}" aria-label="${dateLabel(d)} · ${checked?'Reviewed':'Not reviewed'}"><i>${checked?ic('tick',17):'·'}</i><small>${short(d)}</small></span>`}).join('')}</div>
   <div class="limitBox"><div class="row"><h2>Weekly limit</h2>${btn('progressFocus',f?'Review':'Set limit','Budgets','link')}</div>
    ${f?`<p>${f.category} · ${short(z.start)} – ${short(plus(z.start,6))}</p>
     <div class="row"><b>${money(f.spent,true)} of ${money(f.amount,true)}</b><small>${money(Math.abs(f.remaining),true)} ${f.remaining<0?'over':'left'}</small></div>${bar(f.spent/f.amount*100,f.remaining<0?'#ac472d':'#282723')}`:'<p>Pick one category for the week. Keep your monthly budget intact while you try a smaller change.</p>'}
   </div></section></div>
   <div class="playGrid section"><section><h2>Goal milestones</h2><p>Every quarter of a goal earns 10 XP. Log contributions as you save. Your next milestone updates with each entry.</p>
   ${state.goals.filter(g=>g.target>0).map(g=>{
    const m=milestones(g);
    return btn('goal',`<span class="row"><strong>${esc(g.name)}</strong><b>${m.count*10} XP</b></span><span class="milestoneSteps">${[25,50,75,100].map((n,i)=>`<span class="${m.count>i?'earned':''}">${n}%</span>`).join('')}</span><small>${m.done?'Goal reached':money(m.gap,true)+' until '+m.next+'%'}</small>`,'','plain milestone',g.id)
   }).join('')||btn('goal','Add a target','plus','link')}</section>
   <section><h2>How you level up</h2><p>Every 100 XP unlocks a level. Weekly activities count once each, regardless of how much you save.</p>
   ${z.basics.map(([name,yes,dest])=>btn('nav',`${ic(yes?'tick':'right',16)}<span class="grow">${name}</span><b>${yes?'10':'0'} XP</b>`,'','plain historyLine',dest)).join('')}
   <div class="historyLine"><span class="grow">Goal milestones</span><b>${z.milestoneCount*10} XP</b></div>
   <details><summary>Weekly activities · ${z.historyXP} XP</summary><div class="progressHistory">${z.history.map(h=>`<div class="historyLine"><span class="grow">${dateLabel(h.date)}<small>${[h.review?'Review':'',h.limit?'Limit':'',h.deposit?'Saved':''].filter(Boolean).join(' · ')}</small></span><b>${h.xp} XP</b></div>`).join('')||empty('No weekly activity yet.')}</div></details>
   <p>Points reflect your current plan. Corrections, goal changes or deleting a record can change your level. Points have no cash value.</p></section></div>${history()}`
 }
 function thisWeek(){
  const start=monday(today);
  let w=state.progress.weeks.find(w=>w.start===start);
  if(!w){w={start,review:false,limit:null};state.progress.weeks.push(w)}
  return w
 }
 function win(before,description){
  const z=status(),gain=z.xp-before.xp;
  save(description);
  if(gain>0)modal(z.level>before.level?'Level '+z.level+' unlocked':description,`<div class="reward">${stamp()}<strong>+${gain} XP</strong>
   <p>${z.remaining} XP to level ${z.level+1} · ${z.xp} XP earned</p></div><div class="actions">${btn('nav','View progress','','link','Progress')}${btn('close','Done','','primary')}</div>`)
 }
 function logForm(id){
  const possible=state.goals.filter(g=>!milestones(g).done);
  if(!possible.length)return modal('New savings goal',`<p>${state.goals.length?'All your current targets are funded.':'Create a goal before recording savings.'}</p>${btn('goal','Add goal','plus','primary')}`);
  const options=possible.map(g=>[g.id,g.name+(g.target?' · '+money(g.target-g.saved,true)+' remaining':' · ongoing')]);
  modal('Log a contribution',`<p>Enter savings you’ve already set aside. Your saved balance and remaining target will update. Cove won’t move money or create an expense.</p>
   <label>Goal${select('forGoal',options,id||state.progress.pin,'Savings goal')}</label>
   ${field('value','Amount saved (CAD)','','number','min=".01" required')}
   <p>Recorded today, ${dateLabel(today)}. Your first contribution each week earns 20 XP.</p>${submit('Log savings')}`,v=>{
    if(today!==torontoToday())throw Error('Close this form and reopen it for the new day.');
    const before=status(),oldCount=milestones(state.goals.find(g=>g.id===v.forGoal)).count;
    log(state,v.forGoal,+v.value,today,uid());
    const m=milestones(state.goals.find(g=>g.id===v.forGoal));
    win(before,m.done?'Goal funded':m.count>oldCount?'Milestone reached':'Savings logged')
   })
 }
 function review(){
  const z=status(),w=Weekly.analyse(state.transactions,today);
  modal('Weekly check-in',`<p>${dateLabel(w.start)} – ${dateLabel(w.end)}</p>
    ${w.spend===null?empty('No expenses recorded for this week. Check coverage before marking it reviewed.'):`<div class="stats">${stat('Net spending',money(w.spend,true))}${stat('Prior average',w.average===null?'—':money(w.average,true))}</div>
     ${w.categories.filter(c=>c.rows.length).map(c=>`<div class="historyLine"><span class="grow">${esc(c.name)}<small>${esc(c.lead?.name||'')}</small></span><b>${money(c.spend,true)}</b></div>`).join('')}`}
    <p>${z.currentWeek.review?'Already reviewed this week.':'Check the amounts against your records before confirming. A review counts once per week.'}</p>
    ${!w.rows.length&&!z.currentWeek.review?'<label class="check"><input type="checkbox" name="quiet" required> I checked all my accounts and had no expenses that week.</label>':''}
    ${z.currentWeek.review?btn('progressFull','Read weekly report','','primary'):submit('Mark reviewed',btn('progressFull','Read full report','','link'))}`,v=>{
     if(z.start!==monday(torontoToday()))throw Error('Reopen the review for the new week.');
     if((!w.rows.length&&v.quiet!=='on')||z.currentWeek.review)return;
     thisWeek().review=true;win(z,'Week reviewed')
    })
 }
 function focusForm(){
  const f=focus(state,today),z=status();
  modal('Weekly spending limit',`<p>${short(z.start)} – ${short(plus(z.start,6))} · This experiment is separate from your monthly budget. Set a new one each Monday.</p>
   ${f?`<div class="notice">${f.category} · ${money(f.spent,true)} recorded against ${money(f.amount,true)}.</div><details><summary>View recorded purchases</summary>${table(f.rows)}</details>`:''}
   <label>Category${select('focusCat',expenses,f?.category||'Social','Focus category')}</label>
   ${field('cap','Weekly limit (CAD)',f?.amount??'','number','min=".01" required')}
   ${submit(f?'Update limit':'Set weekly limit')}`,v=>{
    if(z.start!==monday(torontoToday()))throw Error('Close this form and reopen it for the new week.');
    if(!allowed.has(v.focusCat)||!amount(+v.cap))throw Error('Enter a positive limit in dollars and cents.');
    thisWeek().limit={category:v.focusCat,amount:+v.cap};win(z,'Weekly limit set')
   })
 }
 function act(a,v){
  if(a==='progressFull'){dialog.close();Weekly.act('weeklyOpen','');return}
  if(a==='progressWeek')return review();
  if(a==='progressFocus')return focusForm();
  if(a==='progressLog')return logForm(v);
  if(a==='progressUndo'){
   const e=state.progress.entries.find(e=>e.id===v),g=state.goals.find(g=>g.id===e?.goal);
   if(e&&g)modal('Undo this contribution?',`<p>Subtract ${money(e.amount,true)} from ${esc(g.name)} and remove the entry from ${dateLabel(e.date)}. Points will be recalculated.</p>${submit('Undo entry',btn('close','Cancel'))}`,()=>{undo(state,v);save('Entry reversed')})
  }
  if(a==='progressPin'&&state.goals.some(g=>g.id===v)){
   state.progress.pin=state.progress.pin===v?'':v;save(state.progress.pin?'Goal pinned on Overview':'Goal unpinned')
  }
 }
 globalThis.Progress={blank,validate,demo,validId,monday,score,milestones,focus,log,undo,forget,act,goalList,panel,levelChip,history,view};
})();
