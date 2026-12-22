// Eating out, drinks and Amazon: what they add up to, a cap for each, days without them,
// and a short wait before buying something you don't need yet.
(() => {
 'use strict';
 const cents=n=>Math.round(n*100), fmt=n=>money(n,Math.round(n*100)%100!==0);
 const KINDS={
  dining:{name:'Eating out',icon:'Dining',category:'Dining',one:'time',many:'times'},
  drinks:{name:'Drinks',icon:'Social',category:'Social',one:'time',many:'times'},
  amazon:{name:'Amazon',icon:'Shopping',category:'Shopping',one:'order',many:'orders'}
 };
 const keys=Object.keys(KINDS), WAITS=[[1,'1 day'],[2,'2 days'],[7,'1 week'],[30,'1 month']];
 const blank=()=>({caps:{dining:0,drinks:0,amazon:0},waits:[]});
 const day=d=>typeof d==='string'&&/^(19|20|21)\d\d-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
 const amount=n=>Number.isFinite(n)&&n>=0&&n<=9999999&&cents(n)/100===n;
 function validate(v){
  if(v===undefined)return blank();
  const ok=c=>{if(!c)throw Error('Check the habit caps and waiting list.')};
  ok(v&&v.caps&&keys.every(k=>amount(v.caps[k]))&&Array.isArray(v.waits)&&v.waits.length<=300);
  const ids=new Set();
  return {caps:Object.fromEntries(keys.map(k=>[k,v.caps[k]])),waits:v.waits.map(w=>{
   ok(w&&Progress.validId(w.id)&&!ids.has(w.id)&&typeof w.name==='string'&&w.name.trim()&&w.name.length<=80&&amount(w.amount)&&w.amount>0&&day(w.date)&&day(w.until)&&['','skipped','bought'].includes(w.outcome)&&(w.outcome?day(w.closed):w.closed===''));
   ids.add(w.id);return {id:w.id,name:w.name.trim(),amount:w.amount,date:w.date,until:w.until,outcome:w.outcome,closed:w.closed}})};
 }
 // Each purchase belongs to one habit at most. Prime and other memberships are bills, not orders.
 function kind(t){
  if(!expenses.includes(t.category)||t.category==='Bills'||t.category==='Entertainment')return '';
  if(/^(?:amazon|amzn)\b/i.test(t.description)&&!/prime|web services|music|audible/i.test(t.description))return 'amazon';
  return t.category==='Dining'?'dining':t.category==='Social'?'drinks':'';
 }
 const back=(m,n)=>Forecast.monthAdd(m,-n);
 const shift=(d,n)=>new Date(Date.parse(d)+n*864e5).toISOString().slice(0,10);
 function read(rows,date){
  const spend=rows.filter(t=>t.date<=date&&expenses.includes(t.category)),last=spend.reduce((m,t)=>t.date>m?t.date:m,'');
  const m=date.slice(0,7),fresh=last.startsWith(m),cut=fresh?+last.slice(8):0,seen=new Set(spend.map(t=>t.date.slice(0,7)));
  const start=spend.reduce((a,t)=>t.date<a?t.date:a,'9999-99-99');let full=[1,2,3].map(n=>back(m,n)).filter(x=>seen.has(x));
  // A first month that starts part-way through would make the usual amount look too low.
  if(full.length>1&&+start.slice(8)>7)full=full.filter(x=>!start.startsWith(x));
  const out={last,fresh,cut,months:full.length,days:{},kinds:{}};
  for(const k of keys)out.kinds[k]={spent:0,count:0,before:0,usual:0,year:0,last:''};
  const yearStart=shift(date,-364);
  for(const t of spend){
   const k=kind(t);if(!k)continue;const o=out.kinds[k],c=cents(t.amount),tm=t.date.slice(0,7);
   if(t.date>=yearStart)o.year+=c;
   if(c>0&&t.date>o.last)o.last=t.date;
   if(tm===m){o.spent+=c;if(c>0){o.count++;out.days[+t.date.slice(8)]=(out.days[+t.date.slice(8)]||0)+c}}
   if(full.includes(tm)){o.usual+=c;if(+t.date.slice(8)<=cut)o.before+=c}
  }
  for(const o of Object.values(out.kinds)){for(const f of ['before','usual'])o[f]=full.length?Math.round(o[f]/full.length):0;}
  const recent=keys.map(k=>out.kinds[k].last).sort().at(-1);
  out.streak=recent&&last?Math.round((Date.parse(last)-Date.parse(recent))/864e5):null;
  out.quiet=Array.from({length:cut},(_,i)=>i+1).filter(d=>!out.days[d]).length;
  out.total=keys.reduce((n,k)=>n+out.kinds[k].spent,0);out.before=keys.reduce((n,k)=>n+out.kinds[k].before,0);
  return out;
 }
 const now=()=>read(state.transactions,today);
 const plural=(n,w)=>n+' '+w+(n===1?'':'s');

 function calendar(r){
  const y=+current.slice(0,4),m=+current.slice(5),n=new Date(Date.UTC(y,m,0)).getUTCDate(),lead=(new Date(Date.UTC(y,m-1,1)).getUTCDay()+6)%7,top=Math.max(1,...Object.values(r.days));
  const cells=Array.from({length:n},(_,i)=>{const d=i+1,c=r.days[d]||0,known=d<=r.cut;
   return known?c?`<span class="spent" style="--much:${(.32+.68*Math.sqrt(c/top)).toFixed(2)}" title="${mName(current)} ${d} · ${money(c/100,true)}"><i></i><b>${d}</b></span>`:`<span class="gold" title="${mName(current)} ${d} · None of the three"><i></i><b>${d}</b></span>`:`<span class="later"><i></i><b>${d}</b></span>`}).join('');
  return `<div class="habitMonth" role="img" aria-label="${plural(r.quiet,'gold day')} out of ${r.cut} recorded this month">${['M','T','W','T','F','S','S'].map(d=>`<small>${d}</small>`).join('')}${'<span class="blank"></span>'.repeat(lead)}${cells}</div>`;
 }
 function card(k,r){
  const K=KINDS[k],o=r.kinds[k],cap=cents(state.habits.caps[k]),over=cap&&o.spent>cap,diff=o.spent-o.before,trim=Math.round(o.usual/4/500)*5,win=trim>=5?Path.sooner(trim):null;
  return `<section class="habitCard"><div class="focusTop">${badge(K.icon)}<span class="grow"><h2>${K.name}</h2><small>${r.fresh?`${o.count} ${o.count===1?K.one:K.many} this month`:'No records yet this month'}</small></span></div>
   <strong class="habitSum">${money(o.spent/100,true)}</strong>
   ${cap?`${bar(100*o.spent/cap,over?'#b4532f':'var(--gilt)')}<div class="row"><small class="${over?'bad':''}">${money(Math.abs(cap-o.spent)/100,true)} ${over?'over':'left'} of ${fmt(cap/100)}</small>${btn('habitsCap','Change cap','','link',k)}</div>`:`<div class="row"><small>${r.months&&r.fresh?diff>0?`<b class="bad">${fmt(diff/100)} more</b> than usual by now`:diff<0?`<b class="good">${fmt(-diff/100)} less</b> than usual by now`:'Right on your usual pace':'Usually '+fmt(o.usual/100)+' a month'}</small>${btn('habitsCap','Set a cap','plus','link',k)}</div>`}
   <dl><div><dt>Past 12 months</dt><dd>${fmt(Math.round(o.year/100))}</dd></div>${o.last?`<div><dt>Last one</dt><dd>${dateLabel(o.last).replace(', '+today.slice(0,4),'')}</dd></div>`:''}</dl>
   ${trim>=5?`<p class="habitWin">${ic('savings',16)}<span>Skip one in four and keep about <b>${fmt(trim)} a month</b>${win?.months>0?`. On your debt, that’s <b>${Path.span(win.months)} sooner</b>`:win?.interest>=1?`. On your debt, that saves <b>${fmt(Math.round(win.interest))} in interest</b>`:''}.</span></p>`:''}
   ${k==='amazon'?btn('searchAll','See purchases'+ic('arrow',14),'','link','merchant:"Amazon"'):btn('detail','See purchases'+ic('arrow',14),'','link',K.category)}</section>`;
 }
 const waiting=()=>state.habits.waits.filter(w=>!w.outcome).sort((a,b)=>a.until.localeCompare(b.until));
 function kept(){return state.habits.waits.filter(w=>w.outcome==='skipped'&&w.closed.startsWith(today.slice(0,4))).reduce((n,w)=>n+cents(w.amount),0)/100}
 function waits(){
  const list=waiting(),sum=kept();
  return `<section class="section habitWait" id="waiting"><div class="row"><h2>Sleep on it</h2>${btn('habitsWait','Add something','plus','primary')}</div>
   <p>Want something? Park it here first. If you still want it when the time is up, buy it without guilt.</p>
   ${list.map(w=>{const left=Math.round((Date.parse(w.until)-Date.parse(today))/864e5),ready=left<=0;
    return `<div class="habitItem${ready?' ready':''}"><i>${ic(ready?'tick':'Habits',17)}</i><span class="grow"><strong>${esc(w.name)}</strong><small>${money(w.amount,true)} · ${ready?'Time’s up. Still want it?':left===1?'1 day to go':left+' days to go'}</small></span><span class="inline">${btn('habitsSkip','Skip it','',ready?'primary':'pill',w.id)}${btn('habitsBuy','Bought it','','link',w.id)}</span></div>`}).join('')}
   ${sum?`<div class="habitKept">${Florence.coin}<span>You’ve skipped <b>${money(sum,true)}</b> of maybes this year.</span></div>`:''}</section>`;
 }
 function view(){
  const r=now();
  if(!r.last)return `${empty('Import a statement to see what eating out, drinks and Amazon add up to.')}${btn('import','Import','upload','primary')}${waits()}`;
  return `<div class="habitTop"><section class="habitDays"><div class="row"><h2>Gold days</h2><small>${mName(current)}</small></div>${calendar(r)}
     <small>${r.fresh?`A gold day has no eating out, drinks or Amazon. Records run to ${dateLabel(r.last)}.`:`Nothing recorded yet this month. Your last record is ${dateLabel(r.last)}.`}</small></section>
    <section class="habitScore"><div><small>All three, this month</small><strong>${money(r.total/100,true)}</strong><span>${r.months&&r.fresh?`${fmt(Math.abs(r.total-r.before)/100)} ${r.total>r.before?'more':'less'} than usual by day ${r.cut}`:''}</span></div>
     <div class="habitPair"><div>${Florence.coin}<b>${r.quiet}</b><small>gold ${r.quiet===1?'day':'days'}</small></div><div>${ic('flame',28)}<b>${r.streak??0}</b><small>in a row now</small></div></div>
     ${btn('ciTry','Thinking of buying something?','Shopping','pill')}</section></div>
   <div class="habitCards">${keys.map(k=>card(k,r)).join('')}</div>${waits()}
   <p class="pathNote">Eating out is your Dining category and Drinks is your Social category, less anything from Amazon. Prime isn’t counted as an order. Moving a purchase to another category moves it here too.</p>`;
 }
 function teaser(){
  const r=now();if(!r.last)return '';
  const ready=waiting().filter(w=>w.until<=today).length;
  const rows=keys.map(k=>{const o=r.kinds[k],cap=cents(state.habits.caps[k]),base=cap||o.usual,over=base&&o.spent>base;
   return `<span class="habitMini"><span>${KINDS[k].name}</span>${bar(base?100*o.spent/base:0,over?'#b4532f':'var(--gilt)')}<b>${money(o.spent/100)}<small> / ${money(base/100)}</small></b></span>`}).join('');
  return btn('nav',`<span class="focusTop">${badge('Habits','#a97b1f')}<span class="grow"><small>Eating out, drinks and Amazon</small><strong>${plural(r.quiet,'gold day')} this month</strong></span>${ic('right',15)}</span><span class="habitMinis">${rows}</span>
   <small>${ready?`${ready} ${ready===1?'thing is':'things are'} ready to decide on.`:keys.some(k=>state.habits.caps[k])?'Against your caps, or your usual month where there’s no cap.':'Against your usual month. Open to set caps.'}</small>`,'','plain focusCard','Habits');
 }
 function capForm(k){
  const o=now().kinds[k],K=KINDS[k],usual=o.usual/100,ideas=[.9,.75,.6].map(x=>Math.round(usual*x/5)*5).filter((x,i,a)=>x>0&&a.indexOf(x)===i);
  modal('Cap for '+K.name.toLowerCase(),`<p>${usual?`You usually spend about ${fmt(Math.round(usual))} a month here.`:'Pick a monthly amount you’d feel good about.'} Fiorino shows how close you are. It never blocks a purchase.</p>
   ${field('cap','Monthly cap (CAD)',state.habits.caps[k]||'','number','min="0" inputmode="decimal"')}
   ${ideas.length?`<div class="ciQuick" role="group" aria-label="Suggested caps">${ideas.map(x=>btn('habitsIdea','$'+x,'','',x)).join('')}</div>`:''}<p>Leave it empty for no cap.</p>${submit('Save cap')}`,v=>{
    const n=+(v.cap||0);if(!amount(n))throw Error('Enter an amount in dollars and cents.');
    state.habits.caps[k]=n;save(n?'Cap saved':'Cap removed')});
 }
 function waitForm(price){
  modal('Sleep on it',`<p>Write it down, close the tab, see how you feel later.</p>${field('name','What is it?','','text','required maxlength="80" autocomplete="off"')}
   <div class="fields">${field('amount','Price (CAD)',price||'','number','min=".01" inputmode="decimal" required')}<label>Decide in${select('days',WAITS,2,'Decide in')}</label></div>${submit('Park it')}`,v=>{
    const n=+v.amount;if(!v.name.trim()||!amount(n)||!n)throw Error('Add a name and a price in dollars and cents.');
    if(state.habits.waits.length>=300)state.habits.waits=state.habits.waits.filter(w=>!w.outcome||w.closed.startsWith(today.slice(0,4))).slice(-299);
    state.habits.waits.push({id:uid(),name:v.name.trim(),amount:n,date:today,until:shift(today,+v.days),outcome:'',closed:''});save('Parked. Sleep on it.')});
 }
 function act(a,v){
  if(a==='habitsCap'&&KINDS[v])return capForm(v);
  if(a==='habitsIdea'){const f=dialog.querySelector('[name=cap]');if(f)f.value=v;return}
  if(a==='habitsWait')return waitForm(v);
  if(a==='habitsPay'){dialog.close();return Path.pay('',v)}
  const w=state.habits.waits.find(x=>x.id===v&&!x.outcome);if(!w)return;
  w.closed=today;w.outcome=a==='habitsSkip'?'skipped':'bought';
  if(a==='habitsBuy')return save('Enjoy it');
  save('Skipped '+w.name);
  modal('You kept '+money(w.amount,true),`<div class="reward">${Florence.coin}<p>You didn’t need ${esc(w.name)} after all. Move the money now, before it wanders off.</p></div>
   <div class="actions">${btn('close','Later')}${Path.owed().live.length?btn('habitsPay','Put it on my debt','','primary',w.amount):btn('progressLog','Log it as savings','','primary')}</div>`);
 }
 globalThis.Habits={blank,validate,kind,read,view,teaser,act};
})();
