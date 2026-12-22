// The debt plan. Clears what you owe in order, then shows what the same payment could become.
// Works from the balances in Net worth. Nothing here moves money or schedules a payment.
(() => {
 'use strict';
 const LIMIT=600, orders={rate:'Highest rate first',size:'Smallest first'}, rates=[4,5,6,7], spans=[5,10,20,40];
 const cents=n=>Math.round(n*100), fmt=n=>money(n), exact=n=>money(n,true);
 const blank=()=>({extra:0,order:'rate',rate:6});
 function validate(v){
  if(v===undefined)return blank();
  if(!v||!Number.isFinite(v.extra)||v.extra<0||v.extra>1e6||cents(v.extra)/100!==v.extra||!Object.hasOwn(orders,v.order)||!rates.includes(v.rate))throw Error('Check the debt plan settings.');
  return {extra:v.extra,order:v.order,rate:v.rate};
 }

 // ---- arithmetic, in cents
 // roll: once a debt is gone, its payment moves to the next one.
 function run(debts,{extra=0,order='rate',roll=true,monthlyExtra}={}){
  const open=debts.map(d=>({...d,left:d.cents,month:d.cents?0:null}));
  const queue=open.slice().sort((a,b)=>order==='size'?a.cents-b.cents||b.apr-a.apr:b.apr-a.apr||a.cents-b.cents);
  const points=[open.reduce((n,d)=>n+d.left,0)];let interest=0,spare=0,m=0;
  while(points.at(-1)>0&&m<LIMIT){
   m++;let pool=roll?(monthlyExtra?monthlyExtra(m):extra):0;
   for(const d of open){
    if(!d.left){if(roll)pool+=d.pay;continue}
    const charge=Math.round(d.left*d.apr/1200);interest+=charge;d.left+=charge;
    const paid=Math.min(d.pay,d.left);d.left-=paid;if(roll)pool+=d.pay-paid;
    if(!d.left)d.month=m;
   }
   for(const d of queue)if(pool&&d.left){const paid=Math.min(pool,d.left);d.left-=paid;pool-=paid;if(!d.left)d.month=m}
   points.push(open.reduce((n,d)=>n+d.left,0));spare=pool;
  }
  return {months:m,done:points.at(-1)===0,interest,points,spare,debts:queue.map(d=>({id:d.id,month:d.left?null:d.month}))};
 }
 // Month-end deposits, compounded monthly.
 const grow=(value,monthly,rate)=>Math.round(value*(1+rate/1200))+monthly;
 function journey(debts,{extra=0,order='rate',rate=6}={},years=40){
  const plan=run(debts,{extra,order}),monthly=extra+debts.reduce((n,d)=>n+d.pay,0);
  const points=[];let value=0,put=0;
  for(let m=0;m<=years*12;m++){
   if(m&&plan.done&&m>=plan.months){const add=m===plan.months?plan.spare:monthly;value=grow(value,add,rate);put+=add}
   points.push({m,debt:plan.points[Math.min(m,plan.points.length-1)],value,put});
  }
  return {plan,monthly,points};
 }

 // ---- the user's own debts
 function owed(s=state){
  const all=(s.wealth?.accounts||[]).filter(a=>['card','credit','loan'].includes(a.kind)).map(a=>({id:a.id,name:a.name,kind:a.kind,apr:a.apr,pay:cents(a.payment||0),cents:cents(a.balances.at(-1).amount),first:cents(Math.max(...a.balances.map(b=>b.amount))),date:a.balances.at(-1).date}));
  const live=all.filter(d=>d.cents>0);
  return {all,live,ready:live.filter(d=>d.apr!==null&&d.pay>0),missing:live.filter(d=>d.apr===null||!d.pay),
   mortgage:(s.wealth?.accounts||[]).some(a=>a.kind==='mortgage')};
 }
 const settings=(over={})=>({extra:cents(over.extra??state.path.extra),order:over.order||state.path.order,rate:over.rate||state.path.rate});
 const when=(m,short)=>mName(add(current,m),short);
 const span=m=>{const y=Math.floor(m/12),r=m%12;return [y?y+(y===1?' year':' years'):'',r||!y?r+(r===1?' month':' months'):''].filter(Boolean).join(' ')};
 // What an extra amount each month would change, compared with the current plan.
 function sooner(more){
  const d=owed();if(!d.ready.length||!(more>0))return null;
  const s=settings(),a=run(d.ready,s),b=run(d.ready,{...s,extra:s.extra+cents(more)});
  return b.done?{months:a.done?a.months-b.months:null,interest:a.done?(a.interest-b.interest)/100:null}:null;
 }
 // A price in terms that mean something. Used before a purchase.
 function perspective(price){
  if(!(price>0))return '';
  const hour=state.salary*state.rate/100/2080,worst=owed().ready.filter(d=>d.apr>0).sort((a,b)=>b.apr-a.apr)[0],rows=[];
  if(hour>0){const h=price/hour;rows.push([h<1?'Under an hour':'About '+(h<10?Number(h.toFixed(1)):Math.round(h))+(h>=1.05||h<.95?' hours':' hour'),'of take-home pay, at 40 hours a week'])}
  if(worst&&worst.kind!=='loan'){rows.push([exact(price*((1+worst.apr/1200)**12-1)),`interest if it sits on ${esc(worst.name)} for a year`])}
  rows.push([fmt(price*(1+state.path.rate/1200)**240),`in 20 years if you invested it instead, at ${state.path.rate}%`]);
  return `<div class="pathWorth"><strong>What ${exact(price)} really means</strong>${rows.map(([a,b])=>`<div><b>${a}</b><span>${b}</span></div>`).join('')}</div>`;
 }

 // ---- page
 let years=10,preview=null,timer;
 const live=()=>settings(preview===null?{}:{extra:preview});
 function hero(d,s){
  const a=run(d.ready,s),b=run(d.ready,{roll:false});
  if(!a.done)return `<div class="pathHeadline"><span>At this pace</span><strong>Not clearing yet</strong><p>The payments barely cover the interest. Add a little extra below and watch this change.</p></div>`;
  const gain=b.done?b.months-a.months:null,saved=(b.interest-a.interest)/100;
  const line=!b.done?'With minimum payments alone, this balance would never clear.':gain>0||saved>=1?`${gain>0?`<b>${span(gain)} sooner</b> and `:''}<b>${fmt(Math.max(0,saved))} less interest</b> than paying each minimum on its own.`:'Add something extra below to bring this date closer.';
  return `<div class="pathHeadline"><span>Debt-free by</span><strong>${when(a.months)}</strong><p>${line}</p></div>`;
 }
 function chart(j){
  const n=years*12,all=j.points.slice(0,n+1),step=Math.max(1,Math.round(n/120)),pts=all.filter((p,i)=>i%step===0||i===n);
  const top=Math.max(1,...pts.map(p=>p.value)),low=Math.max(0,...pts.map(p=>p.debt)),rough=(top+low)/4,unit=10**Math.floor(Math.log10(rough)),tick=[1,2,2.5,5,10].map(x=>x*unit).find(x=>x>=rough);
  const hi=Math.ceil(top/tick)*tick,lo=low?Math.ceil(low/tick)*tick:0,y=v=>(hi-v)/(hi+lo)*100,x=m=>m/n*100;
  const area=(key,sign)=>`M0 ${y(0)}`+pts.map(p=>`L${x(p.m).toFixed(2)} ${y(sign*p[key]).toFixed(2)}`).join('')+`L100 ${y(0)}Z`;
  const line=(key,sign,list)=>list.map((p,i)=>`${i?'L':'M'}${x(p.m).toFixed(2)} ${y(sign*p[key]).toFixed(2)}`).join('');
  const label=v=>{const a=Math.abs(v)/100;return (v<0?'−':'')+(a>=1e6?'$'+Number((a/1e6).toFixed(2))+'M':a>=1000?'$'+Number((a/1000).toFixed(1))+'K':'$'+Number(a.toFixed(0)))};
  const grid=[];for(let v=hi;v>=-lo-1;v-=tick)grid.push(`<div class="pathGrid${v?'':' zero'}" style="top:${y(v)}%"><small>${label(v)}</small></div>`);
  const free=j.plan.done&&j.plan.months&&j.plan.months<=n?j.plan.months:0;
  const marks=[0,1,2,3,4].map(i=>Math.round(n*i/4));
  return `<div class="pathPlot" data-path-chart data-points="${esc(JSON.stringify(pts.map(p=>[p.m,p.debt,p.value,p.put])))}" data-n="${n}">
   ${grid.join('')}<svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="${low?'Debt falling to zero, then ':''}investments growing over ${years} years"><defs>
    <linearGradient id="leaf" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#e2ac43" stop-opacity=".78"/><stop offset="1" stop-color="#f4dca4" stop-opacity=".18"/></linearGradient>
    <linearGradient id="clay" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#cf6236" stop-opacity=".16"/><stop offset="1" stop-color="#cf6236" stop-opacity=".62"/></linearGradient></defs>
    ${low?`<path d="${area('debt',-1)}" fill="url(#clay)"/><path class="pathLine" pathLength="1" d="${line('debt',-1,pts.filter(p=>!free||p.m<=free+step))}" stroke="#bd5229"/>`:''}
    <path d="${area('value',1)}" fill="url(#leaf)"/><path class="pathLine" pathLength="1" d="${line('value',1,pts.filter(p=>p.m>=free-step))}" stroke="#b07f22"/></svg>
   ${free?`<div class="pathFree${free/n>.7?' left':''}" style="left:${x(free)}%;top:${y(0)}%">${Florence.coin}<span>Debt-free</span></div>`:''}
   <div class="pathGuide" hidden></div><div class="pathTip" hidden></div></div>
   <div class="pathDates" aria-hidden="true">${marks.map(m=>`<small style="left:${x(m)}%">${m?when(m,true).replace(/^\w+\.? /,n>60?'':'$&'):'Now'}</small>`).join('')}</div>
   <div class="pathKey">${low?'<span><i style="background:#cf6236"></i>What you owe</span>':''}<span><i style="background:#d9a02e"></i>Invested</span></div>`;
 }
 function steps(d,s){
  const a=run(d.ready,s),rank=new Map(a.debts.map((x,i)=>[x.id,{i,month:x.month}]));
  const list=d.ready.slice().sort((x,y)=>(rank.get(x.id).month??1e9)-(rank.get(y.id).month??1e9)||rank.get(x.id).i-rank.get(y.id).i);
  const first=a.debts.find(x=>x.month!==0)?.id;
  return `<ol class="pathSteps">${list.map(x=>{const r=rank.get(x.id),pct=x.first?100*(1-x.cents/x.first):0;
   return `<li class="${x.id===first?'now':''}"><i class="pathSeal">${r.month===null?'…':ic(x.id===first?'flame':'tick',14)}</i><div class="grow"><div class="row"><strong>${esc(x.name)}</strong><b>${exact(x.cents/100)}</b></div>
    ${bar(pct,'var(--gilt)')}<small>${x.apr}% interest · ${exact(x.pay/100)} a month${x.id===first&&s.extra?` + ${exact(s.extra/100)} extra`:''}${pct>=1?` · ${Math.floor(pct)}% paid off`:''}</small>
    <div class="row"><span>${r.month===null?'Not cleared at this pace':'Cleared '+when(r.month,true)}</span><span class="inline">${btn('wealthEdit','Edit','','link',x.id)}${btn('pathPay','Log a payment','plus','link',x.id)}</span></div></div></li>`}).join('')}
   ${a.done?`<li class="end"><i class="pathSeal">${Florence.coin}</i><div class="grow"><strong>${when(a.months)}</strong><small>Everything cleared. ${exact(j0(d,s)/100)} a month is yours to invest.</small></div></li>`:''}</ol>`;
 }
 const j0=(d,s)=>s.extra+d.ready.reduce((n,x)=>n+x.pay,0);
 function growth(d,s){
  const j=journey(d.ready,s,40);
  if(!j.monthly)return `<p>Set an amount you could put away each month to see what it might become.</p>`;
  if(!j.plan.done)return '<p>Your growth estimate appears once the plan clears your debts.</p>';
  const late=journey(d.ready,s,35).points.at(-1).value,end=j.points.at(-1).value;
  const at=y=>j.points[y*12],cell=y=>{const p=at(y);return `<div><small>In ${y} years</small><b>${fmt(p.value/100)}</b><span>${p.value?`${fmt((p.value-p.put)/100)} of it is growth`:'Still clearing debt'}</span></div>`};
  return `<div class="pathCells">${[10,20,40].map(cell).join('')}</div><p class="pathLesson">${ic('Forecast',17)}<span>Starting five years later would leave you with <b>${fmt((end-late)/100)} less</b> in 40 years. Time does more of the work than the amount.</span></p>`;
 }
 function body(){
  const d=owed(),s=live(),j=journey(d.ready,s,years);
  return {hero:d.ready.length?hero(d,s):`<div class="pathHeadline"><span>${d.live.length?'Almost there':'Nothing owing'}</span><strong>${d.live.length?'Add the details':'Time to grow'}</strong><p>${d.live.length?'Add an interest rate and monthly payment to see your debt-free date.':'Every dollar you set aside from here can work for you.'}</p></div>`,
   chart:chart(j),steps:d.ready.length?steps(d,s):'',growth:growth(d,s)};
 }
 function view(){
  const d=owed(),s=live(),b=body(),max=Math.max(1000,Math.ceil(s.extra/100/500)*500+500),cost=d.ready.reduce((n,x)=>n+x.cents*x.apr/1200,0)/100;
  if(!d.all.length&&!s.extra)return `<section class="pathHero pathEmpty">${Florence.coin}<h2>Add what you owe</h2><p>Put in each card, loan or line of credit with its balance, interest rate and monthly payment. You’ll get a debt-free date, the best order to pay them, and what the same money could grow into after.</p>
   <div class="inline">${btn('wealthDebt','Add a debt','plus','primary')}${btn('pathStart','I’m debt-free, show me growth','','pill')}</div></section>`;
  const compare=['rate','size'].map(o=>run(d.ready,{...s,order:o})),diff=(compare[1].interest-compare[0].interest)/100;
  return `<section class="pathHero"><div id="pathHero" aria-live="polite">${b.hero}</div>
    <div class="pathDial"><div class="row"><label for="pathExtra">${d.ready.length?'Extra each month':'Invest each month'}</label><output id="pathValue">${fmt(s.extra/100)}</output></div>
     <input type="range" id="pathExtra" min="0" max="${max}" step="10" value="${s.extra/100}" style="--at:${s.extra/max}%">
     <div class="row"><small>${cost>=1?`Interest costs you about ${fmt(cost)} a month right now`:'On top of what you already have invested'}</small>${btn('builderOpen','Find some in my budget','','link')}</div></div></section>
   ${d.missing.length?`<section class="section pathMissing"><h2>Needs a rate or payment</h2>${d.missing.map(x=>btn('wealthEdit',`<span class="grow"><strong>${esc(x.name)}</strong><small>${exact(x.cents/100)} · ${x.apr===null?'Add the interest rate':'Add the monthly payment'}</small></span>${ic('edit',16)}`,'','plain row entry',x.id)).join('')}<small>These are left out of the dates above until they’re filled in.</small></section>`:''}
   <section class="section"><div class="row"><h2>${d.ready.length?'From owing to owning':'What it could become'}</h2><div class="rangeCaps" role="group" aria-label="Years to show">${spans.map(y=>`<button type="button" data-act="pathYears" data-val="${y}" aria-pressed="${years===y}">${y}Y</button>`).join('')}</div></div>
    <div id="pathChart">${b.chart}</div></section>
   <div class="pathGrid2">${d.ready.length?`<section><div class="row"><h2>The order</h2>${btn('wealthDebt','Add debt','plus','link')}</div>
     ${d.ready.length>1?`<div class="chartChoice pathOrder" role="group" aria-label="Order to pay debts">${Object.entries(orders).map(([k,l])=>`<button type="button" data-act="pathOrder" data-val="${k}" aria-pressed="${s.order===k}">${l}</button>`).join('')}</div>
      <small>${compare.every(c=>c.done)&&diff>=1?`Highest rate first saves about ${fmt(diff)}. Smallest first gives you quicker wins.`:'Both orders cost about the same for you, so pick the one you’ll stick with.'}</small>`:''}
     <div id="pathSteps">${b.steps}</div></section>`:''}
    <section><div class="row"><h2>${d.ready.length?'Then let it compound':'Let it compound'}</h2><label class="pathRate"><span class="sr">Yearly return to assume</span>${select('pathRate',rates.map(r=>[r,r+'% a year']),s.rate,'Yearly return')}</label></div>
     <p>${d.ready.length?'Keep making the same payment after your debt is gone, into investments instead.':'The same amount, every month.'}</p><div id="pathGrowth">${b.growth}</div>
     <small>In Canada, growth inside a TFSA isn’t taxed.</small></section></div>
   <p class="pathNote">Estimates from your last recorded balances, with fixed rates and no new charges. Investment returns are an assumption before inflation, not a promise, and they go down some years. ${d.mortgage?'Mortgages are left out. ':''}Keep a little cash aside for surprises before sending everything to debt.</p>`;
 }
 function teaser(){
  const d=owed(),s=settings();
  if(!d.live.length&&!s.extra)return btn('nav',`<span class="focusTop">${badge('Debt','#b4532f')}<span class="grow"><small>Debt plan</small><strong>Get your debt-free date</strong></span>${ic('right',15)}</span><small>Add what you owe to see when it’s gone, and what comes after.</small>`,'','plain focusCard','Debt');
  const a=run(d.ready,s),total=d.live.reduce((n,x)=>n+x.cents,0),first=d.live.reduce((n,x)=>n+x.first,0),pct=first?100*(1-total/first):100;
  const cost=d.ready.reduce((n,x)=>n+x.cents*x.apr/1200,0)/100,b=run(d.ready,{roll:false}),gain=a.done&&b.done?b.months-a.months:0;
  return btn('nav',`<span class="focusTop">${badge('Debt','#b4532f')}<span class="grow"><small>${d.ready.length?'Debt-free by':'Debt plan'}</small><strong>${d.ready.length?a.done?when(a.months):'Needs a bigger payment':d.live.length?'Add rates and payments':'Growing '+fmt(s.extra/100)+' a month'}</strong></span>${ic('right',15)}</span>
   ${d.live.length?`${bar(pct,'var(--gilt)')}<span class="row"><small>${exact(total/100)} to go</small><small>${cost>=1?fmt(cost)+' a month in interest':Math.floor(pct)+'% paid off'}</small></span>${gain>0?`<small>${span(gain)} sooner than paying the minimums.</small>`:''}`:''}`,'','plain focusCard','Debt');
 }
 function pay(id,amount){
  const d=owed();if(!d.live.length)return modal('Log a payment',`<p>Add a debt first, with its balance today.</p>${btn('wealthDebt','Add a debt','plus','primary')}`);
  modal('Log a payment',`<p>For a payment you’ve already made. Fiorino takes it off the last balance you recorded and gives you a florin for every $10.</p>
   <label>Debt${select('debt',d.live.map(x=>[x.id,x.name+' · '+exact(x.cents/100)]),id||run(d.ready,settings()).debts.find(x=>x.month!==0)?.id||'','Debt')}</label>
   ${field('paid','Amount paid (CAD)',amount||'','number','min=".01" inputmode="decimal" required')}
   <p>Interest gets added by your bank, so record the real balance now and then to stay accurate.</p>${submit('Log payment')}`,v=>{
    const a=state.wealth.accounts.find(x=>x.id===v.debt),last=a?.balances.at(-1),paid=cents(+v.paid);
    if(!last||!(paid>0)||paid/100!==+v.paid)throw Error('Enter an amount in dollars and cents.');
    if(paid>cents(last.amount))throw Error(`That’s more than the ${exact(last.amount)} you owe.`);
    const before=Florence.now(),left=(cents(last.amount)-paid)/100;
    a.balances=[...a.balances.filter(b=>b.date!==today),{date:today,amount:left}];
    state.wealth=Wealth.validate(state.wealth);
    Progress.win(before,left?'Payment logged':a.name+' is paid off');
   });
 }
 function refresh(){
  const b=body();for(const [id,html] of [['#pathHero',b.hero],['#pathChart',b.chart],['#pathSteps',b.steps],['#pathGrowth',b.growth]]){const el=$(id);if(el)el.innerHTML=html}
  $('#pathChart')?.classList?.add('settled');
 }
 function commit(){
  clearTimeout(timer);
  if(preview===null)return;
  const value=preview;preview=null;
  if(demo||value===state.path.extra)return;
  state.path.extra=value;save('Plan updated',true);
  const el=$('#pathExtra');el?.focus?.({preventScroll:true});$('#pathChart')?.classList?.add('settled');
 }
 document.addEventListener('input',e=>{
  if(e.target.id!=='pathExtra')return;
  clearTimeout(timer);preview=+e.target.value;e.target.style.setProperty('--at',100*preview/e.target.max+'%');
  $('#pathValue').textContent=fmt(preview);refresh();
 });
 document.addEventListener('change',e=>{
  if(e.target.id==='pathExtra'){clearTimeout(timer);timer=setTimeout(commit,450)}
  if(e.target.id==='pathRate'){state.path.rate=+e.target.value;save('Plan updated',true)}
 });
 document.addEventListener('pointermove',e=>{
  const box=e.target.closest?.('[data-path-chart]');if(!box)return;
  const r=box.getBoundingClientRect(),n=+box.dataset.n,pts=box.pathPoints||=JSON.parse(box.dataset.points),m=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*n;
  const p=pts.reduce((a,b)=>Math.abs(b[0]-m)<Math.abs(a[0]-m)?b:a),g=box.querySelector('.pathGuide'),t=box.querySelector('.pathTip'),at=p[0]/n*100;
  g.hidden=t.hidden=false;g.style.left=at+'%';t.style.left=at+'%';t.classList.toggle('left',at>55);
  t.innerHTML=`<small>${when(p[0],true)}</small>${p[1]?`<span>You owe<b>${fmt(p[1]/100)}</b></span>`:''}${p[2]||!p[1]?`<span>Invested<b>${fmt(p[2]/100)}</b></span><span>You put in<b>${fmt(p[3]/100)}</b></span>`:''}`;
 });
 document.addEventListener('pointerout',e=>{
  const box=e.target.closest?.('[data-path-chart]');
  if(box&&!box.contains(e.relatedTarget))for(const c of ['.pathGuide','.pathTip'])box.querySelector(c).hidden=true;
 });
 function act(a,v){
  if(a==='pathPay')pay(v);
  if(a==='pathYears'&&spans.includes(+v)){years=+v;render();$(`[data-act=pathYears][data-val="${v}"]`)?.focus?.({preventScroll:true})}
  if(a==='pathOrder'&&Object.hasOwn(orders,v)){state.path.order=v;save('Plan updated')}
  if(a==='pathStart'){state.path.extra=100;save('Starting at $100 a month. Slide it to try others.')}
 }
 globalThis.Path={blank,validate,run,journey,owed,sooner,perspective,span,view,teaser,pay,act};
})();
