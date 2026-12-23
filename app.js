'use strict';
const $ = s=>document.querySelector(s), main=$('main'), dialog=$('dialog'), comparisonStatus=$('#comparisonStatus');
const uid=()=>crypto.randomUUID(), add=Forecast.monthAdd;
const torontoToday=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Toronto'});
let today=torontoToday(),current=today.slice(0,7);
const mName=(m,short=false)=>new Date(m+'-12T12:00').toLocaleString('en-CA',{month:short?'short':'long',year:'numeric'});
const dateLabel=d=>new Date(d+'T12:00').toLocaleString('en-US',{month:'short',day:'numeric',year:'numeric'});
const money=(v,cent=false)=>Number(v).toLocaleString('en-CA',{style:'currency',currency:'CAD',maximumFractionDigits:cent?2:0,minimumFractionDigits:cent?2:0});
const delta=(v,c=false)=>(v>0?'+':'')+money(v,c);
const sum=(rows,k='amount')=>Math.round(rows.reduce((a,r)=>a+r[k],0)*100)/100;
const esc=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const paths={
Insights:'M3 20h18M5 16v-5M12 16V4M19 16V8',
Overview:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
Transactions:'M3 7h17m-4-4 4 4-4 4M21 17H4m4 4-4-4 4-4',
Budgets:'M21 12a9 9 0 1 1-9-9v9z M15 2v7h7a9 9 0 0 0-7-7Z',
Goals:'M22 12a10 10 0 1 1-10-10m6 10a6 6 0 1 1-6-6m0 6 9-9m0 0-1 4 3-1m-2-3-4 1 1-3',
Forecast:'M3 17l6-6 4 4 8-10m-6 0h6v6',
Income:'M4 6h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6l16-4v4m4 5h-6v4h6',
user:'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21a8 7 0 0 1 16 0',
up:'M5 19 19 5M6 5h13v13',down:'M19 5 5 19M5 6v13h13',
plus:'M12 5v14M5 12h14',left:'m15 6-6 6 6 6',right:'m9 6 6 6-6 6',chev:'m6 9 6 6 6-6',
arrow:'M3 12h17m-6-6 6 6-6 6',back:'M21 12H4m6-6-6 6 6 6',close:'M6 6l12 12M6 18 18 6',
upload:'M12 16V3M7 8l5-5 5 5M3 15v5h18v-5',
calendar:'M3 5h18v16H3zM3 10h18M7 3v4M17 3v4',
edit:'M4 16 17 3l4 4L8 20l-5 1z M14 6l4 4',
Housing:'M3 10l9-7 9 7v11h-6v-7H9v7H3z',Groceries:'M2 4h3l3 12h11l3-9H6M10 20a1 1 0 1 1-2 0 1 1 0 1 1 2 0M20 20a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
Social:'M8 21h8M12 21v-7L3 4h18L12 14M7 8h10M16 8l5-7',Dining:'M3 3v6q4 5 8 0V3M7 3v18M20 21V3q-5 3-5 11h5',
Travel:'M2 15l8-5V3a2 2 0 0 1 4 0v7l8 5v2l-8-2v4l3 2v1l-5-1-5 1v-1l3-2v-4l-8 2Z',
Transport:'M4 10l2-6h12l2 6M3 10h18v8H3zM5 18v3M19 18v3M6 14h2m8 0h2',
Shopping:'M4 7h16l1 14H3zM8 10V6a4 4 0 1 1 8 0v4',
Health:'M12 21 3 12A6 6 0 0 1 12 4a6 6 0 0 1 9 8Z',
Entertainment:'M9 18V5l12-2v13m-12 2a3 3 0 1 1-6 0 3 3 0 1 1 6 0m12-2a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
Bills:'M5 3h14v18l-4-2-3 2-3-2-4 2zM9 8h6m-6 4h6',
Other:'M4 12h1m6 0h1m6 0h1',lock:'M5 10h14v11H5zM8 10V6a4 4 0 0 1 8 0v4M12 14v3',
savings:'M3 9h18L12 3zM3 21h18M6 12v6m6-6v6m6-6v6',
search:'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M16 16l6 6',
info:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 11v5m0-9v.5',
eye:'M2 12Q12-4 22 12 12 28 2 12M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
hide:'M3 3l18 18M2 12Q5 7 7 7m3-2q7-1 12 7l-3 4m-4 2q-7 2-13-6'
};
paths.pin='M9 3h6M10 3l-1 7-4 4h14l-4-4-1-7M12 14v7';
paths.Progress='M7 4h10v6a5 5 0 1 1-10 0ZM7 6H3v2a5 5 0 0 0 5 5m9-7h4v2a5 5 0 0 1-5 5m-4 2v5m-4 1h8';
paths.Debt='M4 7c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3v10c0 1.7 3.6 3 8 3s8-1.3 8-3V7M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3';paths.Habits='M5 3h14M5 21h14M7 3v4l10 10v4M17 3v4L7 17v4';
paths.play='M7 4l12 8-12 8z';paths.minus='M5 12h14';paths.sun='M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4M17.6 17.6 19 19M19 5l-1.4 1.4M6.4 17.6 5 19';paths.dawn='M3 18h18M7 18a5 5 0 0 1 10 0M12 4v5m-3-2 3-3 3 3M4 11l1.5 1.5M20 11l-1.5 1.5M6 21h12';paths.moon='M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z';
paths.flame='M13 2c2 5-1 7 2 9 2-1 2-3 2-3 6 6 3 13-5 13-7 0-11-8-4-15 0 3 1 4 2 4 1-3 1-5 3-8Z';
paths.tick='M5 12l4 4L19 6';paths.menu='M4 6h16M4 12h16M4 18h16';
paths.Rewards='M2 5h20v14H2zM2 10h20M6 15h4';paths.Weekly=paths.calendar;paths.Wealth=paths.savings;paths.Planning=paths.Bills;paths.Investments=paths.Forecast;paths.Transfers=paths.Transactions;
paths.Deals='M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4zM14 5v2m0 4v2m0 4v2';
paths.bookmark='M6 3h12v18l-6-4-6 4z';paths.refresh='M20 11a8 8 0 1 0-2 6M20 4v7h-7';
paths.adjust='M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 1 4 0 2 2 0 1 1-4 0m6 10a2 2 0 1 1 4 0 2 2 0 1 1-4 0';
function ic(name,s=18){return `<svg class="ic" aria-hidden="true" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]||paths.Other}"/></svg>`}
const color={Housing:'#2f4f9c',Social:'#4a92d0',Groceries:'#cf6236',Dining:'#8b4a9c',Shopping:'#cf9524',Transport:'#0d9590',Travel:'#6f66c6',Health:'#c94f78',Bills:'#8c5a3c',Entertainment:'#e08f78',Education:'#b08a4c',Other:'#b8ada0',Income:'#2c4a94',Investments:'#b98a2e',Transfers:'#a1978d'};
const cats=Object.keys(color),expenses=cats.slice(0,-3), nav=['Overview','Transactions','Budgets','Goals','Debt','Insights','Habits','Deals','Review','Rewards','Progress','Planning','Wealth','Weekly','Forecast','Income','Inbox'];
paths.Inbox=paths.refresh;paths.Review='M9 6h11M9 12h11M9 18h11M3 6l1 1 2-2M3 12l1 1 2-2M3 18l1 1 2-2';
const pageName=n=>({Review:'Needs a look',Deals:'Deal finder',Debt:'Debt plan',Progress:'Florence'}[n]||n);
const modules={views:Ledger,bankFeed:BankFeed,receiptMail:ReceiptMail,receipts:Receipts,inbox:Inbox,daily:Daily,deals:Deals,rewards:Rewards,wealth:Wealth,payday:Payday,billwatch:BillWatch,lifestyle:Lifestyle,rolls:Rolls,progress:Progress,guardrails:Guardrails,funds:Funds,path:Path,habits:Habits};
const badge=(icon,col=color[icon]||'#2f426d')=>`<i class="badge" style="--col:${col}">${ic(icon,19)}</i>`;
const btn=(action,label,icon='',kind='',val='')=>`<button type="button" class="${kind}" data-act="${action}" data-val="${esc(val)}">${icon?ic(icon):''}${label}</button>`;
const iconBtn=(a,i,title,v='')=>btn(a,ic(i)+`<span class="sr">${esc(title)}</span>`,'','icon',v);
const link=(label,page)=>btn('nav',esc(label)+ic('arrow',16),'','link',page);
const bar=(pct,col)=>`<div class="bar"><div style="width:${Math.max(0,Math.min(100,pct||0))}%;background:${col}"></div></div>`;
const options=(list,v)=>list.map(x=>{let [k,l]=Array.isArray(x)?x:[x,x];return `<option value="${esc(k)}" ${k==v?'selected':''}>${esc(l)}</option>`}).join('');
const select=(id,list,v,title)=>`<select aria-label="${esc(title)}" id="${id}" name="${id}">${options(list,v)}</select>`;
const field=(name,label,v='',type='text',extra='required')=>`<label>${esc(label)}<input type="${type}" name="${name}" value="${esc(v)}" ${type==='number'?'step="any" max="9999999999"':''} ${extra}></label>`;
const num=(name,l,v,extra='min="0" required')=>field(name,l,v,'number',extra);
const empty=t=>`<p class="empty">${esc(t)}</p>`;
modules.flow={...Cashflow,act:FlowView.act};
modules.freeze=Freeze;
const blank=()=>({...Object.fromEntries(Object.entries(modules).map(([k,v])=>[k,v.blank()])),salary:0,rate:70,bonus:0,bonusMonth:12,bonusRate:55,cash:0,budgets:Object.fromEntries(expenses.map(k=>[k,0])),transactions:[],excluded:[],goals:[],events:[],rules:[]});
let viewCount=100;
let state=blank(),demo=true,month=current,page='Overview',category='',account='',filter='',q='',period='month',lookback=3,range=24,horizon=24,scenario=true,spending='budget',hidden=false,handle=null,selectedMerchant='',batch=null,backPage='Overview',timer,queued=Promise.resolve();
let activeRaw=null,failedSave=false,pendingSaves=0;
let setupPlan=globalThis.location?.hash==='#keep';
let updateRequested=globalThis.location?.hash==='#updates';
function reportShortcut(){
 const hash=globalThis.location?.hash||'';
 if(hash==='#receipts'){Receipts.act('receiptsOpen','');return true}
 if(hash==='#checkin'){navigate('Overview');return true}
 if(hash==='#freeze'){navigate('Habits');return true}
 if(hash==='#purchase'){month=current;navigate('Overview');CheckView.act('ciTry');return true}
 if(hash==='#guardrails'||hash==='#funds'){Planning.open(hash.slice(1));return true}
 if(hash==='#reconcile'){navigate('Transactions');Audit.act('auditOpen','');return true}
 if(hash==='#level'||hash==='#florence'){navigate('Progress');return true}
 const destination=nav.find(n=>'#'+n.toLowerCase()===hash);
 if(destination){navigate(destination);return true}
 const target=new Map([['#rollovers',['Budgets','rolls']],['#lifestyle',['Insights','lifestyle']],['#subscriptions',['Planning','billwatch']],['#coach',['Insights','advisor']]]).get(hash);
 if(target){navigate(target[0]);document.getElementById?.(target[1])?.scrollIntoView?.({block:'start'});return true}
 const match=/^#category\/([a-z]+)$/i.exec(hash);
 if(!match||!expenses.includes(match[1]))return false;
 page='Budgets';account='';filter='';q='';drill(match[1]);return true
}
function openPendingUpdates(){
 if(!updateRequested||demo||!handle)return;
 updateRequested=false;
 history.replaceState(null,'',location.pathname+location.search);
 importUpdates();
}
globalThis.addEventListener?.('hashchange',()=>{
 if(location.hash==='#sync'&&DeviceSync.hosted()&&!dialog.open){
  if(demo)void DeviceSync.boot();
  else if(handle)DeviceSync.menu();
  else DeviceSync.join();
  return;
 }
 updateRequested=location.hash==='#updates';
 if(!demo&&!dialog.open){if(updateRequested)openPendingUpdates();else reportShortcut()}
});
function stored(){try{return PlanStore.read()}catch{return null}}
function previous(){try{return PlanStore.previous()}catch{return null}}
function showFailure(message){
 failedSave=true;
 if($('#saveStatus'))$('#saveStatus').textContent='Save failed · Export backup';
 toast(message||'Could not save. Export an encrypted backup before closing Fiorino.')
}
globalThis.addEventListener?.('beforeunload',e=>{
 if(failedSave||pendingSaves){e.preventDefault();e.returnValue=''}
});
function toast(s,action){
 const el=$('.toast');clearTimeout(timer);el.hidden=true;
 el.textContent=s;
 if(action)el.innerHTML=`<span>${esc(s)}</span>${btn(action.act,action.label)}`;
 el.hidden=false;timer=setTimeout(()=>el.hidden=true,action?9000:4200)
}
function modal(title,body,submit,wide=false){
 dialog.className=wide?'wide':'';
 dialog.innerHTML=`<div class="row top"><h2>${esc(title)}</h2>${iconBtn('close','close','Close')}</div><form>${body}<div role="alert" class="error"></div></form>`;
 dialog.querySelector('form').onsubmit=async e=>{e.preventDefault();let form=e.currentTarget;let b=form.querySelector('[type=submit]');try{if(b)b.disabled=true;await submit?.(Object.fromEntries(new FormData(form)),form)}catch(err){form.querySelector('.error').textContent=err.message||'Unable to save.'}finally{if(b)b.disabled=false}};
 if(!dialog.open)dialog.showModal();dialog.scrollTop=0;
}
dialog.addEventListener('close',()=>{if(dialog.open)return;dialog.innerHTML='';batch=null;refreshDay();openPendingUpdates()});
const submit=(title='Save changes',left='')=>`<div class="actions">${left}<button class="primary" type="submit">${title}</button></div>`;
function save(msg='Changes saved',background=false,action){
 if(handle){
 const data=DeviceSync.wrap(structuredClone(state)),h=handle;
 pendingSaves++;
 queued=queued.then(async()=>{
  const env=await Vault.seal(h,data);
  if(h!==handle)throw Error('Plan changed. Save the active plan before continuing.');
  activeRaw=await PlanStore.run(()=>PlanStore.write(env,activeRaw,DeviceSync.writing()));
  DeviceSync.saved();
  failedSave=false;toast(msg,action)
 }).catch(err=>showFailure(err.message)).finally(()=>{pendingSaves--});
 }else toast(action?msg+' · Session only':'Session only · Choose Save plan to keep your changes.',action);
 if(!background)dialog.close();if(!dialog.open)render();
}
function navigate(p){if(p==='Deals')DealView.reset();metric='spend';wholeMonths=false;viewCount=100;page=p;filter='';q='';account='';period='month';selectedMerchant='';category='';Ledger.reset();render();window.scrollTo(0,0);Motion.enter()}
const accounts=()=>[...new Set(state.transactions.map(t=>t.account))].sort();
const monthRows=m=>state.transactions.filter(t=>t.date.startsWith(m)&&t.date<=today);
const project=(n=1,opts={},m=current)=>Forecast.project(state,m,n,{bonusCase,includeEstimatedBenefit,...opts});
function totals(m){
 if(m>current){
  const f=forecastRuns(Forecast.duration(current,m)).plan.at(-1);
  return {rows:[],spend:0,income:f.net,saved:f.goals+f.investment,funds:f.funds||0,regular:f.spend,available:f.free,planned:true};
 }
 const rows=monthRows(m),spend=sum(rows.filter(t=>expenses.includes(t.category))),deposits=-sum(rows.filter(t=>t.category==='Income'));
 const f=m<current?project(1,{},m)[0]:project(Forecast.duration(current,m),{events:scenario}).at(-1);
 const income=rows.some(t=>t.category==='Income')?deposits:f.net;
 const actualInvest=sum(rows.filter(t=>t.category==='Investments')),saved=m<current?actualInvest:f.goals+Math.max(f.investment,actualInvest);
 const funds=m<current?0:f.funds||0;
 const regular=m<current?spend:sum(Forecast.regularExpenses(state,rows).filter(t=>expenses.includes(t.category)));
 return {rows,spend,income,saved,funds,regular,available:income-saved-regular-funds,planned:!rows.some(t=>t.category==='Income')}}
function calendar(){return `<div class="calendar">${iconBtn('prev','left','Previous month')}${btn('month',mName(month)+ic('chev',14),'','plain')}${iconBtn('next','right','Next month')}</div>`}
function limitsAt(m){
 const detail=Rolls.forMonth(state,m);
 return Object.fromEntries(expenses.map(k=>[k,detail[k].limit]));
}
function refreshDay(){
 const date=torontoToday();
 if(date===today||document.hidden||dialog.open)return;
 const latest=month===current;
 if(current!==date.slice(0,7))trial=null;
 today=date;current=today.slice(0,7);
 if(latest)month=current;
 render()
}
globalThis.addEventListener?.('focus',refreshDay);
document.addEventListener('visibilitychange',refreshDay);
globalThis.setInterval?.(refreshDay,60000);
function render(){
 if(comparisonStatus)comparisonStatus.textContent='';
 if(demo){Audit.welcome(!!stored());return}
 const active=page==='Receipts'?'Transactions':page==='Detail'?'Budgets':page;
 const waiting=Ledger.count();
 $('#header').innerHTML=`<div class="wrap head"><button class="brand plain" data-act="nav" data-val="Overview"><img alt="" src="mark.svg">Fiorino</button>
 <nav aria-label="Fiorino">${nav.slice(0,6).map((n,i)=>btn('nav',n,n,(active===n?'active ':'')+'dest'+i,n)).join('')}${btn('nav','Planning','Planning','mobilePlanning'+(active==='Planning'?' active':''),'Planning')}${btn('menu',`<span class="moreWord">More</span>${ic('chev',14)}`,'','destMore'+(nav.indexOf(active)>=6?' active':'')+(['Transactions','Goals','Insights'].includes(active)?' mobileMore':''))}</nav>
 <div class="tools">${btn('openSearch','<span>Search</span>','search','searchPill')}${waiting?btn('nav',ic('Review',17)+`<b>${waiting}</b><span class="sr">${waiting===1?'thing needs':'things need'} a look</span>`,'','reviewPill','Review'):''}${Progress.levelChip()}${btn('plan',`<span>${handle?'My plan':'Save plan'}</span>${ic('chev',14)}`,handle?'lock':'user','pill')}${handle?iconBtn('lock','lock','Lock now'):''}</div></div>`;
 const buttons={Inbox:'',Review:btn('auditOpen','Check records','info'),Deals:btn('dealJournal','Savings log','savings')+btn('dealLog','Log savings','plus','primary'),Rewards:btn('rewardsHow','How it works','info')+btn('rewardsEdit','Cards & rates','edit','primary'),Progress:btn('progressLog','Log savings','plus','primary'),Weekly:'',Planning:'',Wealth:'',Insights:btn('detail','All spending','Budgets')+btn('advisorJump','AI coach','Insights','primary'),Overview:btn('import','Import','upload')+btn('add','Add transaction','plus','primary'),Receipts:btn('nav','Transactions','back','link','Transactions'),Transactions:btn('receiptsOpen','Receipts','Bills')+btn('auditOpen','Check records','info')+btn('import','Import statement','upload')+btn('add','Add transaction','plus','primary'),Debt:btn('pathPay','Log a payment','plus','primary'),Habits:'',Budgets:Freeze.forMonth(state,month,today)?btn('freezeEdit','Edit freeze','edit','primary'):btn('budgets','Edit budgets','edit','primary'),Goals:btn('goal','New goal','plus','primary'),Forecast:btn('event','Add change','plus','primary'),Income:(demo?'':btn('updates','Import updates','upload'))+btn('income','Edit income','edit','primary'),Detail:btn('add','Add transaction','plus','primary')};
 main.innerHTML=`<div class="wrap page-${page}">${DeviceSync.badge()}${page==='Detail'?btn('back',pageName(backPage),'back','link back'):''}${page==='Overview'?Desk.head(buttons.Overview):`<div class="title"><div class="inline"><h1>${page==='Detail'?esc(category||'Spending'):pageName(page)}</h1>${['Overview','Insights','Transactions','Budgets','Detail'].includes(page)?calendar():''}</div><div class="inline controls">${buttons[page]}</div></div>`}
 ${!demo&&!handle?`<div class="notice sessionNote">This plan is open for this session. ${btn('protect','Keep on this device','lock','link')}</div>`:''}
 ${page==='Habits'?Freeze.view():['Budgets','Debt'].includes(page)?Freeze.summary():''}
 ${({Inbox:Daily.view,Review:Ledger.review,Deals:DealView.view,Rewards:RewardView.view,Progress:Progress.view,Weekly:Weekly.view,Planning:Planning.view,Wealth:Wealth.view,Overview:overview,Insights:insightsView,Transactions:transactions,Receipts:Receipts.view,Budgets:budgets,Debt:Path.view,Habits:Habits.view,Goals:goals,Income:incomeView,Forecast:forecast,Detail:trendDetail})[page]()}</div>`;
 $('footer').innerHTML=`<div class="wrap row"><span>CAD · ${handle?'Encrypted on this browser':'Session only'}</span>${btn('plan','Plan & backups','lock','link','')}</div>`;
 $('footer button').id='saveStatus'; attachChart();Motion.tabs();Florence.mount();if(page==='Deals')DealView.attach();if(page==='Detail')attachTrends();if(page==='Insights'){Questions.attach();Advisor.detect()}
}
function coveragePanel(){
 if(demo||!state.transactions.length)return '';
 const list=accounts(),missing=list.filter(a=>!state.transactions.some(r=>r.account===a&&r.date.startsWith(month)));
 return `<div class="coverage"><span>${ic('Income',17)} ${list.length} accounts · ${state.transactions.length.toLocaleString('en-CA')} records</span>
 ${btn('coverage',missing.length?'Partial month · Check coverage':'Account coverage', 'info','link')}</div>`
}
function coverageDialog(){
 const names=accounts();
 const marked=state.transactions.filter(t=>Audit.needsReview(t));
 modal('Account coverage',`<p>Dates show the first and last recorded transactions by account. Newer activity and pending charges may be missing. Select an account to review its records.</p>
 ${names.map(name=>{
 let rows=state.transactions.filter(t=>t.account===name),dates=rows.map(t=>t.date).sort(),end=dates.at(-1);
 return btn('accountRows',`<span><strong>${esc(name)}</strong><small>${dateLabel(dates[0])} – ${dateLabel(end)}</small></span><span>${rows.length.toLocaleString('en-CA')} ${ic('right',14)}</span>`,'','plain row entry',name)
 }).join('')}${marked.length?btn('reviewRows',`Review ${marked.length} items`,'edit','link'):''}
 ${state.note?`<p><strong>At import</strong> · ${esc(state.note)}</p>`:''}<div class="actions">${btn('import','Import activity','upload','primary')}</div>`)
}
function changesCard(){
 if(demo||!monthRows(month).length)return '';
 const data=expenses.map(k=>[k,compare(k)]).filter(([,d])=>d.months.length&&d.current>0&&d.delta>0).sort((a,b)=>b[1].delta-a[1].delta).slice(0,3);
 if(!data.length)return '';
 const [cat,focus]=data[0],lead=focus.drivers[0],frozen=Freeze.forMonth(state,month,today)?.item(cat);
 const cap=frozen?.limit??limitsAt(month)[cat],over=(frozen?.spent??focus.current)-cap;
 const hint=lead&&lead.delta>0?`<div class="notice focusTip"><span><strong>${esc(lead.name)}</strong> added ${money(lead.delta,true)} versus its average. ${(frozen||state.budgets[cat])&&over>0?(frozen?Freeze.name(frozen.name):cat)+' ran '+money(over,true)+' over your '+money(cap)+' limit.':cat+' was '+money(focus.delta,true)+' above average.'}</span>${btn('focusMerchant','See purchases'+ic('arrow',15),'','link',cat)}</div>`:'';
 return `<section class="section"><div class="row"><h2>Above your usual spending</h2>${link('All categories','Budgets')}</div>
 <p>Compared with the prior ${lookback} months where records exist. Select a category to check what changed.</p>${hint}
 <div class="signals">${data.map(([k,d])=>{let top=d.drivers[0];return btn('detail',`${badge(k)}<span class="grow"><strong>${k}</strong><small>${esc(top.name)} · ${delta(top.delta,true)}</small></span><b>${delta(d.delta)}</b>${ic('right',15)}`,'','plain signal',k)}).join('')}</div></section>`
}
function overview(){return Home.view()}
function donut(t){
 let parts=expenses.map(k=>[k,sum(t.rows.filter(r=>r.category===k))]).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]);
 if(parts.length>5)parts=[...parts.slice(0,4),['All others',parts.slice(4).reduce((a,b)=>a+b[1],0)]];
 let offset=0,total=parts.reduce((a,r)=>a+r[1],0);
 return `<section><div class="row"><h2>Spending by category</h2>${link('View all','Budgets')}</div>
 ${!parts.length?empty('Add a transaction or import your statements to see the breakdown.')+btn('import','Import statement','upload','link'):`<div class="breakdown"><button class="ring plain" data-act="detail" aria-label="Explore all spending">
 <svg viewBox="0 0 126 126">${parts.map(([c,v])=>{let p=v/total*100,start=offset;offset+=p;return `<circle cx="63" cy="63" r="53" pathLength="100" transform="rotate(-90 63 63)" fill="none" stroke="${color[c]||'#e6dfd2'}" stroke-width="16" stroke-dasharray="${parts.length===1?100:Math.max(.1,p-1.05)} 100" stroke-dashoffset="${-start}" data-act="detail" data-val="${c}"><title>${c} · ${money(v,true)}</title></circle>`}).join('')}</svg>
 <span><small>Spent</small><b>${money(t.spend)}</b></span></button>
 <div class="legend">${parts.map(([c,v])=>btn('detail',`<span><i style="background:${color[c]||'#e6dfd2'}"></i>${c}</span><b>${money(v)}</b>${ic('right',14)}`,'','plain',c)).join('')}</div></div>`}</section>`}


const ranges=[[3,'3 months'],[6,'6 months'],[12,'12 months'],[24,'2 years'],[60,'5 years']];
let chartData=[];
function chartPanel(n,compact=false,runs=forecastRuns(n)){
 const {plan,base,basis}=runs;
 chartData=plan;const last=plan.at(-1),diff=plan.some((r,i)=>r.cash!==base[i].cash);
 const set=[state.cash,...plan.map(x=>x.cash),...base.map(x=>x.cash)];
 let hi=Math.max(...set,1),lo=Math.min(...set,0),unit=Math.pow(10,Math.floor(Math.log10((hi-lo)/4))),step=[1,1.5,2,2.5,3,4,5,6,8,10].map(i=>i*unit).find(i=>i>=(hi-lo)/4);
 const floor=Math.floor(lo/step)*step,ticks=Math.ceil((hi-floor)/step),y=v=>12+144*(1-(v-floor)/(ticks*step)),x=i=>i*560/(n-1);
 const line=p=>p.map((r,i)=>`${i?'L':'M'}${x(i)} ${y(r.cash)}`).join(' ');
 const label=v=>Math.abs(v)>=1000?(v<0?'−':'')+'$'+Number((Math.abs(v)/1000).toFixed(2))+'k':money(v,v!==Math.round(v));
 const mainLine=line(plan);
 return `<section class="chart"><div class="row"><h2>Cash forecast</h2>${select(compact?'range':'horizon',ranges,n,'Forecast horizon')}</div>
 <div class="chartsum"><b class="amount" id="projected">${money(last.cash,true)}</b><span id="projectedDate">by ${mName(last.month,true)}</span></div>
 <div class="plot"><div class="yaxis">${Array.from({length:ticks+1},(_,i)=>`<span style="top:${y(floor+i*step)}px">${label(floor+i*step)}</span>`).join('')}</div>
 <div class="curves"><svg viewBox="0 0 560 168" preserveAspectRatio="none" role="img" aria-label="Monthly cash after all planned spending and contributions">
 <defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#798cb9" stop-opacity=".42"/><stop offset="1" stop-color="#e3d1b1" stop-opacity=".06"/></linearGradient></defs>
 ${Array.from({length:ticks+1},(_,i)=>`<path d="M0 ${y(floor+i*step)}h560" stroke="#ebe5da" stroke-dasharray="4 4"/>`).join('')}
 <path d="${mainLine}L560 156H0Z" fill="url(#fade)"/>
 ${diff?`<path d="${line(base)}" fill="none" stroke="#b1a79d" stroke-width="2" stroke-dasharray="6 5"/>`:''}
 <path d="${mainLine}" fill="none" stroke="#243b71" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
 </svg>
 ${plan.map((r,i)=>`<button class="point ${i===n-1?'highlight':''}" style="left:${x(i)/5.6}%;top:${y(r.cash)}px" data-i="${i}" aria-label="${mName(r.month)} ${money(r.cash,true)}"></button>`).join('')}
 <div class="xticks">${Array.from({length:Math.min(6,n)},(_,j)=>Math.round(j*(n-1)/(Math.min(6,n)-1))).map(i=>`<small style="left:${x(i)/5.6}%">${mName(plan[i].month,true).split(' ')[0]}${n>12?" ’"+plan[i].month.slice(2,4):''}</small>`).join('')}</div></div></div>
 <div class="row chartfoot"><div class="keys"><span>${trial?'Trial':'Plan'}</span>${diff?'<span>Without changes</span>':''}</div>${compact?link('See forecast','Forecast'):''}</div>
 ${compact?`<small>From ${mName(current,true)} · ${basis==='history'?'Recent spending':'Category budgets'}${trial?' · Trial expense enabled':''}</small>`:forecastSummary(plan)}</section>`
}
function attachChart(){
 let el=$('.curves');if(!el)return;
 function show(i){let r=chartData[i];$('#projected').textContent=money(r.cash,true);$('#projectedDate').textContent='by '+mName(r.month,true);el.querySelectorAll('.point').forEach((b,j)=>b.classList.toggle('highlight',i===j))}
 el.onpointermove=e=>{const b=el.getBoundingClientRect();show(Math.max(0,Math.min(chartData.length-1,Math.round((e.clientX-b.left)/b.width*(chartData.length-1)))))};
 el.onpointerleave=()=>show(chartData.length-1);el.onfocusin=e=>show(+e.target.dataset.i);
}
function goalPanel(compact=false){return Progress.goalList(compact)}
const stat=(l,v,cls='')=>`<div class="stat"><small>${l}</small><b class="${cls}">${v}</b></div>`;
function goals(){
 const f=forecastRuns(1).plan[0];
 return `<div class="grid">${goalPanel()}<section><h2>Monthly plan</h2><div class="stats">${stat('Savings',money(f.goals,true))}${stat('Investments',money(f.investment,true))}</div>
 <p>Forecast shows <strong>${money(Math.abs(f.free),true)}${f.free<0?' in shortfall':' left'}</strong> in ${mName(current)} after spending and contributions.${f.extra?' Includes your trial expense.':''}</p>
 <p>Monthly totals include savings logged this month. Contributions run through the deadline month. For an early departure, use the date you need the money ready.</p><p>Log new contributions in Florence. Importing a transfer does not change goal progress or move money.</p>${link('Review forecast','Forecast')}<div class="goProgress">${Progress.levelChip()}${link('Your Florence','Progress')}</div></section></div>${Progress.history()}`
}
function table(rows,n=Infinity){
 const linked=state.receipts?.length?Receipts.link(state.transactions,state.receipts):null;
 return rows.length?`<div class="txs">${[...rows].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,n).map(t=>`<div class="tx">
 <button class="plain" data-act="edit" data-val="${esc(t.id)}">${badge(t.category)}<span><strong>${esc(t.description)}</strong>${linked?.has(t)?Receipts.hint(linked.get(t)):''}<small>${dateLabel(t.date)} · ${esc(t.account)}${Audit.needsReview(t)?' · Review':''}${t.date>today?' · Future':''}</small></span></button>
 ${btn('detail',esc(t.category),'','chip',t.category)}<button class="plain value ${t.amount<0?'good':''}" data-act="edit" data-val="${esc(t.id)}">${t.amount<0?'+':''}${money(Math.abs(t.amount),true)} ${ic('right',14)}</button></div>`).join('')}</div>`:empty('No matching transactions.')
}
const accountFilter=()=>select('account',[['','All accounts'],...accounts()],account,'Account');
function filtered(){const query=Ledger.parseQuery(q);return state.transactions.filter(t=>(period==='yearReview'?t.date.startsWith(month.slice(0,4))&&Audit.needsReview(t):period==='review'?Audit.needsReview(t):period==='all'||t.date.startsWith(month))&&(!account||account===t.account)&&(!filter||filter===t.category)&&Ledger.matches(t,query))}
function result(){let rows=filtered();return `${Ledger.strip(rows)}${Ledger.list(rows,viewCount)}${rows.length>viewCount?btn("more","Show more transactions","chev","link"):""}`}
function transactions(){
 return `<section><div class="filters"><label class="search">${ic('search')}<input id="query" value="${esc(q)}" aria-label="Search transactions" placeholder="Search a place, >100 or 52.35"></label>${select('period',[['month',mName(month,true)],['all','All dates'],['yearReview',month.slice(0,4)+' · Needs review'],['review','All dates · Needs review']],period,'Dates')}${accountFilter()}${select('filter',[['','All categories'],...cats],filter,'Category')}</div>${Ledger.chips()}<div id="result">${result()}</div></section><div id="bulk" aria-live="polite">${Ledger.bulkBar()}</div>`
}
const compare=(cat)=>Drivers.compare(state.transactions.filter(t=>t.date<=today),month,cat,trendOptions());
function budgets(){
 const frozen=Freeze.forMonth(state,month,today);
 if(frozen)return Freeze.budgetPage(frozen);
 const limits=Rolls.forMonth(state,month);
 const observed=!!CheckView.cover().last;
 let data=expenses.map(c=>[c,compare(c)]).sort((a,b)=>b[1].current-a[1].current),total=Object.values(limits).reduce((a,b)=>a+b.limit,0),all=compare('');
 return `${Builder.card()}<section class="section"><div class="row"><h2>Monthly budgets</h2>${btn('detail','Explore all spending'+ic('arrow',16),'','link')}</div>
 <div class="stats">${stat('Spent',observed?money(all.current,true):'—')}${stat('Budget',money(total,true))}${stat('Remaining',observed?money(total-all.current,true):'—',observed&&total<all.current?'bad':'')}</div>
 <div class="row reviewToolbar"><h2>Compare categories</h2>${rangeButtons()}</div>
 ${CheckView.reportNote()}<p>Choose a category to see which purchases, refunds and merchants changed your spending.</p>
 <div class="budget labels"><span>Category</span><span>Spent / Limit</span><span>Prior average</span><span>Change</span></div>
 ${data.map(([c,d])=>{let {base,carry,limit}=limits[c];return btn('detail',`<strong>${badge(c)}${c}</strong><div>${observed?money(d.current,true):"—"} <small>/ ${base?money(limit,true):'Unset'}${carry?' · '+delta(carry,true)+' rolled':''}</small>${base&&observed?`<small class="categoryLeft">${money(Math.abs(limit-d.current),true)} ${limit>=d.current?'left':'over'}</small>`:''}${bar(limit?d.current/limit*100:base&&d.current>0?100:0,base&&d.current>limit?'#db805a':color[c])}</div><span>${d.months.length?money(d.average,true):'—'}</span><span class="${observed&&d.delta>0?'bad':''}">${observed&&d.months.length?delta(d.delta,true):'—'} ${ic('right',14)}</span>`,'','budget plain',c)}).join('')}</section>${Rolls.view()}`
}
const changeClass=d=>d>0?'bad':d<0?'good':'';
function incomeView(){
 const s=state;
 return `<div class="grid"><section><h2>Compensation</h2>
 ${[['Annual base salary',money(s.salary)],['Base pay kept',+s.rate.toFixed(2)+'%'],['Monthly take-home estimate',money(s.salary*s.rate/1200,true)],['Recurring bonus'+(s.bonus?' · '+mName(current.slice(0,4)+'-'+String(s.bonusMonth).padStart(2,'0')).split(' ')[0]:''),s.bonus?money(s.bonus):'None'],['Bonus kept',s.bonusRate+'%'],['Opening cash · '+mName(current,true),money(s.cash,true)]].map(([l,v])=>`<div class="row entry"><span>${l}</span><b>${v}</b></div>`).join('')}
 <p>Use the share you keep after deductions. Income is smoothed across 12 months. Imported deposits replace planned income on Overview for that month.</p>${link('See forecast','Forecast')}</section>${eventList()}</div>`
}
function forecast(){
 const runs=forecastRuns(horizon),{plan,hist,basis,options}=runs;
 const choices=[['budget','Category budgets']];
 if(hist.average>0)choices.push(['history','Recent spending · '+money(hist.average,true)+'/mo']);
 const funded=state.funds.length>0;
 const keys=['net','bonus','spend','benefit',...(trial?['extra']:[]),...(funded?['funds']:[]),'goals','investment','free','cash'];
 const labels=['Take-home','Net bonus','Net spending','Gym credit',...(trial?['Trial cost']:[]),...(funded?['Annual funds']:[]),'Goals','Invested','Left over','Cash'];
 return `<div class="grid">${chartPanel(horizon,false,runs)}<section><h2>Scenario</h2>
 <label>Monthly spending${select('spending',choices,basis,'Spending basis')}</label>
 ${scenarioTools(plan)}${trialControls(plan)}
 <p>Opening cash on 1 ${mName(current)} was set to <strong>${money(state.cash,true)}</strong>. Check this amount each month. Preview choices reset when you reopen your plan.</p>
 <div class="planLinks">${link('Edit pay & opening cash','Income')}${btn('fundsOpen',funded?money(plan[0].funds,true)+' for annual bills this month':'Plan for annual bills','calendar','link')}</div></section></div>
 ${FlowView.panel()}${FlowView.score(runs)}${compareForecasts(runs)}${timeline(plan)}
 <section class="section"><h2>Monthly breakdown</h2>
 <p>Opening cash plus ${money(sum(plan,'net'),true)} take-home, less ${money(sum(plan,'spend'),true)} spending, ${funded?money(sum(plan,'funds'),true)+' for annual bills, ':''}${money(sum(plan,'goals'),true)} savings and ${money(sum(plan,'investment'),true)} investments gives <strong>${money(plan.at(-1).cash,true)}</strong> in closing cash.</p>
 <p>Pay includes net bonuses. Spending includes ${trial?'trial costs and ':''}any gym credits. Each row covers a full month. This month includes logged savings and uses at least the spending (${money(options.recordedSpend,true)}) and investments (${money(options.recordedInvestment,true)}) recorded so far, before reimbursements. Pay is estimated from Income. No investment returns assumed.</p>
 <div class="scroll"><table><thead><tr>${labels.map(l=>'<th>'+l+'</th>').join('')}</tr></thead><tbody>
 ${plan.map(r=>`<tr><td>${mName(r.month,true)}</td>${keys.map(k=>`<td class="${r[k]<0?'bad':''}">${money(r[k],true)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`
}
function incomeForm(){
 let s=state;
 modal('Income & opening cash',`<div class="fields">${num('salary','Annual gross salary',s.salary)}${num('rate','Take-home (%)',s.rate)}${num('bonus','Recurring gross bonus',s.bonus)}<label>Bonus month${select('bonusMonth',Array.from({length:12},(_,i)=>[i+1,new Date(2026,i,1).toLocaleString('en',{month:'long'})]),s.bonusMonth,'Bonus month')}</label>${num('bonusRate','Bonus take-home (%)',s.bonusRate)}${num('cash','Available at month start',s.cash,'required')}</div>
 <p>For biweekly pay, divide a normal net cheque × 26 by salary and multiply by 100. Rates are estimates. Exclude money already saved toward goals from opening cash.</p>${submit()}`,v=>{
 if(v.rate>100||v.bonusRate>100)throw Error('Enter percentages from 0 to 100.');
 for(let k of Object.keys(v))s[k]=+v[k];save()
 })
}
function itemForm(kind,id,seed){
 const list=state[{goal:'goals',event:'events',edit:'transactions'}[kind]],old=list.find(t=>t.id===id),o=old||seed||{},header={goal:'goal',event:'pay or benefit change',edit:'transaction'}[kind];
 let body='';
 if(kind==='goal') body=`${field('name','Goal or account name',o.name,'text','required maxlength="70"')}<label>Goal type${select('type',[['travel','Trip'],['investment','Investment account'],['savings','Savings']],o.type,'Goal type')}</label>
 <div class="fields">${num('target','Target amount',o.target??0)}${num('saved','Already saved',o.saved??0)}${num('monthly','Monthly contribution',o.monthly??0)}${field('deadline','Save by',o.deadline,'date','')}</div>
 <p>Enter 0 per month to split the remaining target through the deadline month. For ongoing investments, set the target to 0 and leave the date blank.</p>`;
 if(kind==='event') body=`<label>Change${select('type',[['raise','Raise · percentage increase'],['promotion','Promotion · new annual salary'],['bonus','One-time gross bonus'],['benefit','Gym reimbursement']],o.type,'Change type')}</label>
 ${field('month','Effective month',o.month||current,'month')}<div id="eventAmount">${amountFields(o.type||'raise',o)}</div>`;
 if(kind==='edit') body=`${o.review?`<div class="notice">${esc(o.review).replace(/\.$/,'')}. Check this entry and save to mark reviewed.</div>`:''}${field('description','Merchant or description',o.description,'text','required maxlength="300"')}
 <div class="fields">${field('date','Transaction date',o.date||(month===current?today:month+'-01'),'date')}${num('amount','Amount (CAD)',Math.abs(o.amount)||'','min=".01" required')}
 <label>Direction${select('direction',[['1','Money out'],['-1','Money in / refund']],o.amount<0?-1:1,'Direction')}</label>
 <label>Category${select('category',cats,o.category||category||filter||'Other','Category')}</label></div>
 ${field('account','Account nickname',o.account||account||'Manual','text','list="names" required maxlength="80"')}<datalist id="names">${options(accounts())}</datalist>
 <label class="check"><input type="checkbox" name="rule">Use this category for this merchant, including future purchases</label>
 <p>Mark card payments as Transfers. Refunds should use the original spending category.</p>`;
 if(kind==='edit'&&(o.sourceLabel||o.postedDate||o.sourceDate))body=`<div class="auditSource"><small>${o.imported?'Imported description':'Source label'}${o.sourceDate?' · Statement ending '+dateLabel(o.sourceDate):''}${o.postedDate?' · Posted '+dateLabel(o.postedDate):''}</small><strong>${esc(o.sourceLabel||o.description)}</strong>${o.priorCategory&&o.category!==o.priorCategory?`<small>Earlier category · ${esc(o.priorCategory)}</small>`:''}</div>`+body;
 if(kind==='edit')body+=Funds.paymentField(o)+'<div id="guardrailAdvice" aria-live="polite"></div>';
 if(kind==='edit'&&old)body=Receipts.forCharge(old)+body+`<div class="historyLink">${btn('ledgerMerchant','Your history with '+esc(Ledger.merchant(old))+ic('arrow',15),'','link',Ledger.merchant(old))}</div>`+(old.billMatched?'<label class="check"><input type="checkbox" name="unmatch">Clear paid bill match (restore the commitment separately in Planning)</label>':'');
 modal((old?'Edit ':'Add ')+header,body+submit(old?'Save changes':'Add '+header,old?btn('delete','Delete','','link bad'):''),
 v=>{
 let item={id:o.id||uid(),...v};
 for(let k of ['name','description','account'])if(k in item&&!item[k].trim())throw Error('Enter a name.');
 for(let k of ['monthly','target','saved','amount'])if(k in item)item[k]=+item[k];
 if(kind==='goal'&&((v.type!=='investment'&&(!item.target||!v.deadline))||(!item.monthly&&(!item.target||!v.deadline))))throw Error('Provide a target and deadline, or a monthly amount for an ongoing investment.');
 if(kind==='event'){
  if(v.type==='benefit')item.confirmed=v.confirmed==='on';
  if(v.high)item.high=+v.high;else delete item.high;
  checkEvent(item);
 }
 if(kind==='edit'){
 if(old?.billMatched&&!v.unmatch)item.billMatched=true;
 delete item.unmatch;
 for(const k of ['statementRef','postedDate','sourceLabel','sourceDate','priorCategory','imported'])if(o[k]!==undefined)item[k]=o[k];
 item.confirmed=true;
 item.amount=Math.round(item.amount*100)/100*(v.category==='Income'?-1:+v.direction);
 if(!v.fundId)delete item.fundId;
 else {
  const fund=state.funds.find(f=>f.id===v.fundId);
  if(!Funds.eligible(item,fund,old))throw Error('Choose an expense in the fund’s due month or clear the annual fund.');
  item.fundCap=old?.fundId===fund.id&&old.fundCap?old.fundCap:fund.amount;
 }
 if(v.rule){let name=Drivers.merchant(item.description);state.rules=state.rules.filter(r=>r.name!==name);state.rules.push({name,category:v.category});for(const t of list)if(Drivers.merchant(t.description)===name&&(expenses.includes(t.category)||t.category===o.category)){t.category=v.category;t.confirmed=true;delete t.review}}
 delete item.direction;delete item.rule;
 month=item.date.slice(0,7);if(page==='Transactions'){filter='';account='';q=''}
 }
 if(old)list[list.indexOf(old)]=item;else list.push(item);save()
 });
 if(kind==='edit'){
 const cat=dialog.querySelector('#category'),dir=$('#direction');cat.onchange=()=>{if(cat.value==='Income')dir.value='-1'};
 Guardrails.bind(dialog.querySelector('form'),old);
 }
 if(kind==='event')$('#type').onchange=e=>$('#eventAmount').innerHTML=amountFields(e.target.value,e.target.value===o.type?o:{});
 if(old)dialog.querySelector('[data-act=delete]').onclick=()=>modal('Delete '+header+'?',`<p>This will remove the selected ${header} from your plan.${kind==='goal'?' This also removes its contribution log and recalculates florins.':''}</p>${submit('Delete',btn('close','Cancel'))}`,()=>{if(kind==='edit')return Ledger.remove(old.id);if(kind==='goal')Progress.forget(old.id);list.splice(list.indexOf(old),1);save('Deleted')});
}
function budgetForm(){
 modal('Monthly spending limits',`<p>Use 0 for categories without a budget. Forecasts use base limits. Rollover amounts only affect spending budgets and recalculate when you edit a limit.</p><div class="fields">${expenses.map(k=>num(k,k,state.budgets[k])).join('')}</div>${submit()}`,v=>{expenses.forEach(k=>state.budgets[k]=+v[k]);save()})
}
function importForm(){
 modal('Import statements',`<p>Use transaction exports from one account at a time. Files are read on this device. Leave out full account numbers.</p>
 <div class="banklinks"><a href="https://easyweb.td.com/" target="_blank" rel="noopener noreferrer">TD EasyWeb ↗</a><a href="https://www.americanexpress.com/en-ca/account/login" target="_blank" rel="noopener noreferrer">Amex Canada ↗</a></div><p>Sign in at the bank and export account activity as CSV. Return here and select those files. Fiorino never asks for your bank password.</p>
 <label>CSV, TSV, OFX or QFX<input type="file" name="file" accept=".csv,.tsv,.ofx,.qfx,.txt" multiple required></label>
 ${field('account','Account nickname',account,'text','placeholder="e.g. Amex Cobalt" list="names" required maxlength="80"')}<datalist id="names">${options(demo?[]:accounts())}</datalist>
 <div class="fields"><label>Format${select('format',[['auto','Detect automatically'],['amex','American Express'],['td','TD split columns'],['bank','Negative purchases'],['card','Positive purchases']],'auto','Format')}</label><label>Date order${select('order',[['auto','Detect automatically'],'MDY','DMY','YMD'],'auto','Date order')}</label></div>
 <p>Keep the same nickname to flag duplicates. PDF statements must first be exported as transaction data. Possible matches are unchecked for review.</p>${submit('Review transactions')}`,async(v,f)=>{
 if(!v.account.trim())throw Error('Enter the account nickname.');
 let rows=[],warnings=new Set(),skipped=0,existing=[...state.transactions,...state.excluded];
 for(let file of f.elements.file.files){
 if(file.size>12000000||/\.pdf$/i.test(file.name))throw Error('Choose a transaction export under 12 MB.');
 let res=Importer.parse(await file.text(),{account:v.account.trim(),format:v.format,dateOrder:v.order});
 await Importer.prepare(res.rows);
 const matches=Importer.matchRows(res.rows,[...existing,...rows.filter(t=>!t.dup)],!!state.note);
 for(const [i,r] of res.rows.entries()){
  const m=matches[i];
  r.id=uid();r.dup=m.kind!=='new';r.dupReason=m.reason;
  if(m.match)r.dupReason+=' · '+(m.reason.includes('compare with')?'':m.match.account+' · '+m.match.date+' · ')+m.match.description;
  r.sourceLabel=r.description;r.imported=true;
  const rule=expenses.includes(r.category)&&state.rules.find(rule=>rule.name===Drivers.merchant(r.description));
  if(rule){r.category=rule.category;r.confirmed=true}
  rows.push(r)
 }
 res.warnings.forEach(x=>warnings.add(x));skipped+=res.skipped;
 }
 if(!rows.length)throw Error([...warnings].join(' ')||'No transactions recognized. Check the file type and date order.');
 batch=rows;review([...warnings],skipped)
 })
}
function review(warnings,skipped){
 const dup=batch.filter(t=>t.dup).length;
 modal('Check your transactions',`<p>${batch.length} found · ${dup} matches unchecked · ${skipped} skipped. Positive amounts are purchases. Negative amounts are credits.</p>
 ${warnings.length?`<div class="notice">${esc(warnings.join(' '))}</div>`:''}
 <div class="preview">${batch.map((r,i)=>`<div class="previewRow"><input type="checkbox" aria-label="Include row ${i+1}" name="r${i}" ${r.dup?'':'checked'}><span>${esc(r.description)}<small>${esc(r.date)}${r.dupReason?' · '+esc(r.dupReason):''}</small></span><b>${money(r.amount,true)}</b>${select('c'+i,cats,r.category,'Category for row '+(i+1))}</div>`).join('')}</div>
 ${submit('Import selected',btn('import','Back','back','link'))}`,v=>{
 const rows=batch.flatMap(({dup,dupReason,...r},i)=>{
  if(!v['r'+i])return [];
  if(r.category!==v['c'+i])r.confirmed=true;
  r.category=v['c'+i];return [r]
 });
 if(!rows.length)throw Error('Choose at least one row or close to import nothing.');
 if(demo){state=blank();demo=false}
 delete state.landing;
 state.transactions.push(...rows);month=rows.map(t=>t.date.slice(0,7)).sort().at(-1);navigate('Transactions');save('Imported '+rows.length+' rows')
 },true)
}


function validate(data,preserveIDs=false){
 const s=blank(),valid=(x)=>Number.isFinite(x)&&Math.abs(x)<1e12;
 const check=b=>{if(!b)throw Error('Invalid Fiorino plan. Check your file.')};
 const isMonth=x=>/^(19|20|21)\d\d-(0[1-9]|1[0-2])$/.test(x),date=x=>typeof x==='string'&&x.length===10&&isMonth(x.slice(0,7))&&/^\d{4}-\d\d-\d\d$/.test(x)&&!isNaN(Date.parse(x));
 const str=x=>typeof x==='string'&&x.length<=600;
 for(let key of ['cash','salary','rate','bonus','bonusRate','bonusMonth']){check(valid(data[key]));s[key]=data[key]}
 for(let k of expenses){check(valid(data.budgets[k]??0));s.budgets[k]=data.budgets[k]??0}
 check(s.bonusMonth>=1&&s.bonusMonth<=12&&Number.isInteger(s.bonusMonth));
 for(let k of ['events','goals','transactions','rules','excluded']){
 if(k==='excluded'&&data[k]===undefined)continue;
 check(Array.isArray(data[k]));
 const used=new Set();
 for(let v of data[k]){
 if(k==='transactions'||k==='excluded'){
  check(date(v.date)&&valid(v.amount)&&str(v.description)&&str(v.account)&&cats.includes(v.category));
  for(const key of ['postedDate','sourceDate'])if(v[key]!==undefined)check(date(v[key]));
  for(const key of ['statementRef','sourceLabel'])if(v[key]!==undefined)check(str(v[key]));
  for(const key of ['confirmed','separate','imported','billMatched'])if(v[key]!==undefined)check(typeof v[key]==='boolean');
  if(v.priorCategory!==undefined)check(cats.includes(v.priorCategory))
  if(v.fundId!==undefined)check(Progress.validId(v.fundId));
  if(v.fundCap!==undefined)check(v.fundId&&valid(v.fundCap)&&v.fundCap>0);
 }
 if(k==='goals')check(str(v.name)&&['travel','investment','savings'].includes(v.type)&&[v.saved,v.monthly,v.target].every(valid)&&(!v.deadline||date(v.deadline)));
 if(k==='events')checkEvent(v);
 if(k==='rules')check(str(v.name)&&cats.includes(v.category));
 const stable=(k==='goals'&&Progress.validId(v.id))||(preserveIDs&&typeof v.id==='string'&&/^(?:[0-9a-f]{64}|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/.test(v.id));
 const id=stable&&!used.has(v.id)?v.id:uid();
 used.add(id);s[k].push({...v,id})
 }}
 for(const [k,mod] of Object.entries(modules))s[k]=mod.validate(data[k]);
 if(!s.goals.some(g=>g.id===s.progress.pin))s.progress.pin='';
 if(str(data.note))s.note=data.note;
 if(typeof data.landing==='string'&&isMonth(data.landing))s.landing=data.landing;
 return s
}
function planMenu(){
 modal('Your plan',`<p>${handle?(DeviceSync.trusted()?'Quick access is on for this browser. Lock now clears the remembered key.':'This browser locks after 15 minutes of inactivity.'):'This plan only lasts until you close or refresh the page. Set a passphrase to keep it.'}</p>
 <div class="choices">
 ${handle&&DeviceSync.hosted()?btn('cloudMenu',DeviceSync.linked()?'Device sync':'Sync devices','refresh','primary'):''}
 ${handle&&DeviceSync.linked()&&Passcode.enabled()?btn('pinSettings','Set or change passcode','lock'):''}
 ${handle&&!DeviceSync.linked()&&!Passcode.enabled()?btn(DeviceSync.trusted()?'cloudForget':'cloudTrust',DeviceSync.trusted()?'Stop remembering this device':'Remember this device','lock'):''}
 ${!DeviceSync.linked()&&DeviceSync.hosted()?btn('cloudJoin','Open synced plan','refresh'):''}
 ${!demo&&!handle?btn('protect','Save with a passphrase','lock','primary'):''}
 ${handle?btn('export','Export encrypted backup','down')+btn('lock','Lock now','lock'):''}
 ${!handle&&stored()?btn('unlock','Unlock saved plan','lock','primary'):''}
 ${!demo?btn('nav','Daily inbox','refresh','','Inbox')+btn('updates','Import updates','upload'):''}
 ${btn('open','Open plan file','upload','')}
 ${previous()?btn('previous','Open previous encrypted plan','back'):''}
 ${!demo&&!handle?btn('discard','Discard session','','link bad'):''}
 </div><p>Unlocking uses the password you choose in Fiorino. Clearing site data removes both the active plan and the previous copy. Export an encrypted backup before switching devices. A forgotten passphrase cannot be recovered.</p>`)
}
function protect(newPassword=false){
 let existing;
 try{existing=PlanStore.read()}catch(err){modal('Unable to save',`<p>${esc(err.message)}</p>${btn('close','Return to plan')}`);return}
 const reuse=existing&&!newPassword;
 const old=existing?'<p>Fiorino will keep the previously saved plan as an encrypted backup. You can open it from My plan. Only the most recent previous version is kept.</p>':'';
 modal('Keep this plan on this device',`<p><strong>${state.transactions.length.toLocaleString('en-CA')} records · ${accounts().length} accounts</strong></p><p>Each time you open Fiorino in this browser profile, enter your password to unlock this plan. Changes save automatically. You can choose to remember this browser on a private device.</p>${old}
 ${reuse?field('password','Current Fiorino password','','password','autocomplete="current-password" required')+btn('newPassword','Use a new password instead','','link'):'<p>Choose a unique password and keep it separate from your bank login. Fiorino cannot recover it.</p>'+passwordFields()}
 ${DeviceSync.trustChoice(false)}${submit('Save & encrypt',btn('close','Cancel'))}`,async v=>{
  const form=dialog.querySelector('form');
  if(!reuse&&v.password!==v.confirm)throw Error('Passwords must match.');
  if(reuse){
   try{await Vault.open(JSON.parse(existing),v.password)}
   catch{throw Error('Check your current Fiorino password or choose a new one. Your saved plan is unchanged.')}
  }
  const key=await Vault.create(v.password),env=await Vault.seal(key,state);
  if(!dialog.open||form!==dialog.querySelector('form'))return;
  await queued;
  const raw=await PlanStore.run(()=>{
   if(!dialog.open||form!==dialog.querySelector('form'))return null;
   return PlanStore.replace(env,existing)
  });
  if(!raw)return;
  activeRaw=raw;handle=key;failedSave=false;DeviceSync.start(null,false);resetLock();
  if(setupPlan){
   setupPlan=false;
   if(globalThis.history?.replaceState)history.replaceState(null,'',location.pathname+location.search+'#rewards');
   navigate('Rewards')
  }
  dialog.close();render();toast('Encrypted on this device · Changes save automatically');
  if(v.trust)await DeviceSync.remember(key);
  try{await globalThis.navigator?.storage?.persist?.()}catch{}
 })
}
function passwordFields(){return field('password','New passphrase · at least 12 characters','','password','minlength="12" autocomplete="new-password" required')+field('confirm','Confirm passphrase','','password','autocomplete="new-password" required')}
let lockTimer;
function resetLock(){
 clearTimeout(lockTimer);
 if(handle&&!DeviceSync.trusted())lockTimer=setTimeout(lockPlan,15*60*1000);
}
for(const evt of ['pointerdown','keydown','scroll']) document.addEventListener(evt,resetLock,{passive:true});
function loadPlan(data,h,landing,raw=null,source=null,remembered=false){
 activeRaw=h?raw:null;failedSave=false;
 state=data;demo=false;handle=h;DeviceSync.start(source,remembered);resetLock();month=landing||current;scenario=true;trial=null;includeEstimatedBenefit=false;bonusCase='mid';horizon=range=24;spending='budget';lookback=3;dialog.close();if(!reportShortcut())navigate('Overview');return DeviceSync.openSession()
}
function unlock(env=null,restore=false,special=false){
 const raw=restore?null:stored();
 if(!restore&&!raw)return;
 if(!restore)env=JSON.parse(raw);
 modal(restore?'Open encrypted backup':'Unlock your plan',`<div class="unlockArt" aria-hidden="true"></div>${updateRequested&&!restore?'<p>After unlocking, choose your update file to review the new pay and benefit entries.</p>':''}${field('password','Fiorino password','','password','autocomplete="current-password" required')}${restore?'':DeviceSync.trustChoice(special)}${special&&!PlanStore.revision()?'<p>Next, confirm that this is the plan you want on both devices.</p>':''}${submit('Unlock',btn('close','Cancel'))}`,async v=>{
 const unlockForm=dialog.querySelector('form');
  let obj;try{obj=await Vault.open(env,v.password)}catch{throw Error('Check your passphrase and backup file.')}
 if(!restore&&stored()!==raw)throw Error('Plan changed in another window. Close and unlock again.');
 if(!dialog.open||dialog.querySelector('form')!==unlockForm)return;
  const opening=loadPlan(validate(obj.data,!restore),restore?null:obj.handle,undefined,raw,restore?null:obj.data);
  if(!restore&&v.trust)await DeviceSync.remember(obj.handle);
  if(special&&!restore&&!DeviceSync.linked()){
   await opening;
   if(handle===obj.handle&&!dialog.open)DeviceSync.setup()
  }
 })
}
async function lockPlan(){
 await queued;
 if(failedSave){
  modal('Changes could not be saved',`<p>Export your encrypted backup before locking. Closing this window will lose unsaved edits.</p>${btn('export','Export encrypted backup','down','primary')}${btn('close','Back to plan')}`);
  return
 }
 if(DeviceSync.trusted()){
  try{await DeviceSync.forget()}catch{modal('Could not lock', '<p>Close other Fiorino tabs and try again. The saved key could not be removed.</p>');return}
 }
 location.reload();
}
function openPlan(){
 modal('Open plan file',`<p>Choose a Fiorino starter file or encrypted backup. Bank exports go under Import statement.</p><label>Plan file<input type="file" name="file" accept=".json,.cove" required></label>
 ${demo?'':'<label class="check"><input type="checkbox" required>Switch away from this plan. Unsaved changes will be lost.</label>'}${submit('Open plan')}`,async v=>{
 if(v.file.size>20000000)throw Error('Choose a file under 20 MB.');
 let obj;try{obj=JSON.parse(await v.file.text())}catch{throw Error('Choose a valid Fiorino plan file.')}
 if(obj.cove===1)return unlock(obj,true);
 let data=validate(obj);
 loadPlan(data,null,current);
 if(setupPlan)protect();else toast('Opened on this device · Choose Keep on this device to save it')
 })
}
function chooseMonth(){
 const months=[...new Set(state.transactions.map(t=>t.date.slice(0,7)))].sort().reverse();
 modal('Choose month',`${field('month','Month',month,'month','min="1900-01" max="2199-12" required')}${submit('View month',btn('goto','This month','','link',current))}
 <p>Months with transactions</p><div class="choices dates">${months.map(m=>btn('goto',mName(m,true),'','',''+m)).join('')}</div>`,v=>goMonth(v.month))
}
function goMonth(m){wholeMonths=false;viewCount=100;dialog.close();month=m;period='month';selectedMerchant='';render();Motion.enter()}
function changeWindow(value,button){
 if(!timeWindows.includes(value))return;
 const group=[...main.querySelectorAll('.periods')].indexOf(button.closest('.periods'));
 const expanded=[...main.querySelectorAll('.monthlyReview details[open]')].map(d=>d.id);
 lookback=value;selectedMerchant='';render();
 for(const detail of main.querySelectorAll('.monthlyReview details')){
  if(expanded.includes(detail.id))detail.open=true;
 }
 main.querySelectorAll('.periods [aria-pressed=true]')[group]?.focus({preventScroll:true});
 // The status survives replacement of main. Never copy hidden amounts into it.
 if(page==='Insights'&&!demo&&comparisonStatus){
  const headline=hidden?'':main.querySelector('.reviewHeadline')?.textContent.trim();
  comparisonStatus.textContent=`Comparing the prior ${lookback} months.`+(headline?' '+headline:'');
 }
}
function drill(c){
 if(c==='All others'){navigate('Budgets');return}
 if(c&&!expenses.includes(c)){navigate('Transactions');filter=c;render();return}
 if(page!=='Detail')backPage=page;
 metric='spend';wholeMonths=false;page='Detail';category=c;selectedMerchant='';render();window.scrollTo(0,0);Motion.enter()
}
document.addEventListener('click',async e=>{
 const el=e.target.closest('[data-act]');if(!el)return;
 let {act:a,val:v=''}=el.dataset;
 if(a.startsWith('pin'))return Passcode.act(a);
 if(a.startsWith('bankFeed'))return BankFeed.act(a);
 if(Passcode.enabled()&&demo&&(a==='cloudJoin'||(a==='unlock'&&PlanStore.revision()))){
  dialog.close();return Passcode.boot(true);
 }
 if(a.startsWith('cloud'))return DeviceSync.act(a);
 if(!demo&&a.startsWith('daily'))return Daily.act(a,v);if(a.startsWith('rewards')&&!demo)return RewardView.act(a,v);
 if(a.startsWith('audit')&&!demo)return Audit.act(a,v);
 if(a.startsWith('deal')&&!demo)return DealView.act(a,v);
 if(a.startsWith('desk')&&!demo)return Desk.act(a,v);
 if(a.startsWith('ci')&&!demo)return CheckView.act(a,v);
 if(a==='flow')return showFlow(v);
 for(const [k,mod] of Object.entries({...modules,weekly:Weekly,home:Home,ledger:Ledger,florence:Florence,builder:Builder}))if(a.startsWith(k))return mod.act(a,v);
 switch(a){
 case 'menu':modal('All pages',`<div class="deskMenu">${[...nav.slice(6),...nav.slice(0,6)].map((n,i)=>btn('nav',pageName(n),n,page===n?'active':'',n)).join('')}</div>`);break;
 case 'nav':if(dialog.open)dialog.close();navigate(v);break;
 case 'openSearch':Command.open();break;
 case 'quickAdd':itemForm('edit','',JSON.parse(v));break;
 case 'searchAll':navigate('Transactions');q=v;period='all';render();break;
 case 'advisorJump':document.getElementById('advisor')?.scrollIntoView({behavior:'smooth'});break;
 case 'advisorTab':Advisor.choose(v);break;
 case 'advisorApply':Advisor.target();break;
 case 'advisorDevice':await Advisor.generate();break;
 case 'advisorSetup':Advisor.setup();break;
 case 'advisorDetail':dialog.close();drill(v);break;
 case 'back':navigate(backPage);break;
 case 'window':changeWindow(+v,el);break;
 case 'trendMonth':case 'dayRows':case 'weekday':chartRows(a,v);break;
 case 'heat':{const [cat,m]=v.split('|');month=m;drill(cat);break}
 case 'idea':compareIdea(v);break;
 case 'askAI':await coachPreview();break;
 case 'prev':case 'next':goMonth(add(month,a==='prev'?-1:1));break;
 case 'goto':goMonth(v);break;
 case 'month':chooseMonth();break;
 case 'hide':hidden=!hidden;render();break;
 case 'math':modal('How it works',`<p>Income minus spending and contributions gives the estimated amount left.</p><p>Recorded deposits replace estimated pay for that month. Card payments and transfers are excluded. Refunds reduce spending. Current and future months reserve planned goals, annual funds and the larger of planned or recorded investments. A linked annual payment reduces available cash only by the amount above the fund. Past months use recorded expenses and investments.</p><p>The spending budget is the sum of category limits. The forecast starts in ${mName(current)}, independent of the month selected here.</p>`);break;
 case 'detail':if(dialog.open)dialog.close();drill(v);break;
 case 'updates':importUpdates();break;
 case 'trialExpense':trialForm();break;
 case 'clearTrial':trial=null;render();break;
 case 'focusMerchant':{const name=compare(v).drivers[0]?.name;drill(v);if(name){selectedMerchant=name;render();$('#purchases').scrollIntoView({behavior:'smooth'})}break}
 case 'checkRows':showCheck(v);break;
 case 'checkGroup':{let [key,index]=v.split('|');showCheck(key,Number(index));break}
 case 'merchant':selectedMerchant=v;render();if(v)$('#purchases').scrollIntoView({behavior:'smooth'});break;
 case 'add':itemForm('edit','');break;
 case 'edit':case 'goal':case 'event':itemForm(a,v);break;
 case 'budgets':budgetForm();break;
 case 'income':incomeForm();break;
 case 'close':dialog.close();break;
 case 'import':importForm();break;
 case 'plan':planMenu();break;
 case 'coverage':coverageDialog();break;
 case 'accountRows':case 'reviewRows':dialog.close();navigate('Transactions');account=v;period=a==='reviewRows'?'review':'all';render();break;
 case 'more':viewCount+=150;$('#result').innerHTML=result();break;
 case 'fresh':loadPlan(blank(),null);navigate('Income');incomeForm();break;
 case 'open':openPlan();break;
 case 'protect':protect();break;
 case 'newPassword':protect(true);break;
 case 'previous':if(previous())unlock(JSON.parse(previous()),true);break;
 case 'unlock':unlock();break;
 case 'lock':await lockPlan();break;
 case 'discard':modal('Discard this session?',submit('Discard changes',btn('close','Cancel')),()=>location.reload());break;
 case 'export':{
 await queued;
 const data=await Vault.seal(handle,state);
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));a.download='Fiorino-'+today+'.cove';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);break;
 }
 }
});
main.onchange=e=>{
 let v=e.target.value;
 switch(e.target.id){
 case 'rcMonth':Receipts.setMonth(v);return;
 case 'period':period=v;break;
 case 'filter':filter=v;break;
 case 'category':category=v;break;
 case 'metric':metric=v;break;
 case 'wholeMonths':wholeMonths=e.target.checked;break;
 case 'account':account=v;break;
 case 'range':range=+v;break;
 case 'horizon':horizon=+v;break;
 case 'scenario':scenario=e.target.checked;break;
 case 'bonusCase':bonusCase=v;break;
 case 'estimate':includeEstimatedBenefit=e.target.checked;break;
 case 'spending':spending=v;break;
 default:return;
 }
 selectedMerchant='';render()
};
main.oninput=e=>{
 if(e.target.id==='trimRate'){
  trimRate=+e.target.value;
  const data=insightData(),available=data.categories.filter(c=>optionalCategories.includes(c.category)&&c.spend>0);
  $('#trimPct').textContent=trimRate+'%';$('#trimResult').innerHTML=trimLabels(available,data.partial);return
 }
 if(e.target.id==='query'){q=e.target.value;$('#result').innerHTML=result();Ledger.typed()}};
render();
if(setupPlan){
 if(globalThis.history?.replaceState)history.replaceState(null,'',location.pathname+location.search);
 openPlan()
}
else if(Passcode.enabled())void Passcode.boot().catch(()=>toast('Check your browser storage and reopen Fiorino.'));
else if(stored()||globalThis.location?.hash==='#sync')void DeviceSync.boot();
else if('localStorage' in globalThis){
 try{PlanStore.read()}catch(err){modal('Check browser storage',`<p>${esc(err.message)}</p>${btn('open','Open plan file','upload')}`)}
}

