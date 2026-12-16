'use strict';
const $ = s=>document.querySelector(s), main=$('main'), dialog=$('dialog');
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
paths.Weekly=paths.calendar;paths.Wealth=paths.savings;paths.Planning=paths.Bills;paths.Investments=paths.Forecast;paths.Transfers=paths.Transactions;
function ic(name,s=18){return `<svg class="ic" aria-hidden="true" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]||paths.Other}"/></svg>`}
const color={Housing:'#177864',Social:'#ee945d',Groceries:'#80bda5',Dining:'#8687ca',Shopping:'#e8bb63',Transport:'#75a7cf',Travel:'#49aaaf',Health:'#dc8593',Bills:'#8ca06a',Entertainment:'#b07fb7',Education:'#b17b5f',Other:'#acb9b6',Income:'#14856d',Investments:'#198472',Transfers:'#919d9c'};
const cats=Object.keys(color),expenses=cats.slice(0,-3), nav=['Overview','Insights','Transactions','Budgets','Planning','Wealth','Weekly','Goals','Forecast','Income'];
const modules={wealth:Wealth,payday:Payday,billwatch:BillWatch,lifestyle:Lifestyle,rolls:Rolls};
const badge=(icon,col=color[icon]||'#247d70')=>`<i class="badge" style="--col:${col}">${ic(icon,19)}</i>`;
const btn=(action,label,icon='',kind='',val='')=>`<button type="button" class="${kind}" data-act="${action}" data-val="${esc(val)}">${icon?ic(icon):''}${label}</button>`;
const iconBtn=(a,i,title,v='')=>btn(a,ic(i)+`<span class="sr">${esc(title)}</span>`,'','icon',v);
const link=(label,page)=>btn('nav',esc(label)+ic('arrow',16),'','link',page);
const bar=(pct,col)=>`<div class="bar"><div style="width:${Math.max(0,Math.min(100,pct||0))}%;background:${col}"></div></div>`;
const options=(list,v)=>list.map(x=>{let [k,l]=Array.isArray(x)?x:[x,x];return `<option value="${esc(k)}" ${k==v?'selected':''}>${esc(l)}</option>`}).join('');
const select=(id,list,v,title)=>`<select aria-label="${esc(title)}" id="${id}" name="${id}">${options(list,v)}</select>`;
const field=(name,label,v='',type='text',extra='required')=>`<label>${esc(label)}<input type="${type}" name="${name}" value="${esc(v)}" ${type==='number'?'step="any" max="9999999999"':''} ${extra}></label>`;
const num=(name,l,v,extra='min="0" required')=>field(name,l,v,'number',extra);
const empty=t=>`<p class="empty">${esc(t)}</p>`;
const blank=()=>({...Object.fromEntries(Object.entries(modules).map(([k,v])=>[k,v.blank()])),salary:0,rate:70,bonus:0,bonusMonth:12,bonusRate:55,cash:0,budgets:Object.fromEntries(expenses.map(k=>[k,0])),transactions:[],goals:[],events:[],rules:[]});
function sample(){
 const s=blank();
 const ahead=n=>new Date(Date.parse(today)+n*86400000).toISOString().slice(0,10);
 s.wealth=Wealth.demo(current);
 s.payday={cash:1240,asOf:today,next:ahead(9),buffer:300,cadence:14,commitments:[
  {kind:'bill',name:'Internet',amount:65,due:ahead(2)},{kind:'debt',name:'Loan payment',amount:350,due:ahead(5)}]};
 s.lifestyle={month:add(current,-4),window:3,before:5900,after:6480};
 s.rolls={Dining:{mode:'surplus',start:add(current,-3),cap:75}};
 Object.assign(s,{salary:108000,rate:72,bonus:8000,bonusMonth:+add(current,7).slice(5),cash:6200,
 budgets:{...s.budgets,Housing:1575,Social:350,Groceries:520,Dining:380,Shopping:220,Transport:180,Bills:140,Entertainment:80,Health:120,Other:100},
 goals:[{id:uid(),name:'Italy trip',type:'travel',target:4800,saved:3120,monthly:0,deadline:add(current,4)+'-20'},
 {id:uid(),name:'TFSA',type:'investment',target:12000,saved:5100,monthly:550,deadline:add(current,12)+'-28'},
 {id:uid(),name:'Emergency fund',type:'savings',target:10000,saved:7800,monthly:0,deadline:add(current,9)+'-15'}],
 events:[{id:uid(),type:'raise',amount:6,month:add(current,3)},{id:uid(),type:'promotion',amount:132000,month:add(current,8)}]});
 for(let m=0;m<13;m++){
 const rows=[['Apartment rent','Housing',1575],['No Frills','Groceries',113.82],['Farm Boy','Groceries',81.4],['Loblaws','Groceries',107.23],['No Frills','Groceries',65.29],['Coffee House','Dining',12.25],['Pizzeria','Dining',57.83],['Café Milano','Dining',32.4],['Fresh Kitchen','Dining',43.46],['Sushi Bar','Dining',91.32],['PRESTO','Transport',74],['Uber','Transport',25.10],['Uniqlo','Shopping',85.15],['Amazon','Shopping',73.29],['Hydro','Bills',76.22],['The Rooftop','Social',62.32],['Bar Isabel','Social',94.75],['The Rooftop','Social',45.25],['LCBO','Social',53.25],['Bar Isabel','Social',64.4]];
 if(!m)rows.push(['The Rooftop','Social',145.6],['Concert tickets','Social',96],['Bar Isabel','Social',79.34]);
 const last=m?28:+today.slice(-2);
 if(last>=4)s.transactions.push({id:uid(),description:'Sample Music Subscription',category:'Bills',amount:m?10:12,date:add(current,-m)+'-04',account:'Travel Visa'});
 for(const [day,net] of [[1,3240],[15,3240]])if(day<=last)s.transactions.push({id:uid(),description:'Sample payroll',category:'Income',account:'Chequing',date:add(current,-m)+'-'+String(day).padStart(2,'0'),amount:-net}); const days=[1,2,4,7,11,2,5,8,9,12,2,10,3,15,9,3,6,10,14,24];
 rows.forEach(([description,category,a],i)=>s.transactions.push({id:uid(),description,category,account:i===0?'Chequing':i%3?'Travel Visa':'Amex',date:add(current,-m)+'-'+String(m?days[i]:Math.ceil((i+1)/rows.length*last)).padStart(2,'0'),amount:!m||!i?a:Math.round(a*(1+0.24*Math.sin(i+m))*100)/100}));
 }
 return s;
}
let viewCount=100;
let state=sample(),demo=true,month=current,page='Overview',category='',account='',filter='',q='',period='month',lookback=3,range=24,horizon=24,scenario=true,spending='budget',hidden=false,handle=null,selectedMerchant='',batch=null,backPage='Overview',timer,queued=Promise.resolve();
const storage='cove-budget-v1';
let updateRequested=globalThis.location?.hash==='#updates';
function reportShortcut(){
 const hash=globalThis.location?.hash||'';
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
 updateRequested=location.hash==='#updates';
 if(!dialog.open){if(updateRequested)openPendingUpdates();else reportShortcut()}
});
function stored(){try{return localStorage.getItem(storage)}catch{return null}}
function toast(s){clearTimeout(timer);$('.toast').hidden=false;$('.toast').textContent=s;timer=setTimeout(()=>$('.toast').hidden=true,4200)}
function modal(title,body,submit,wide=false){
 dialog.className=wide?'wide':'';
 dialog.innerHTML=`<div class="row top"><h2>${esc(title)}</h2>${iconBtn('close','close','Close')}</div><form>${body}<div role="alert" class="error"></div></form>`;
 dialog.querySelector('form').onsubmit=async e=>{e.preventDefault();let form=e.currentTarget;let b=form.querySelector('[type=submit]');try{if(b)b.disabled=true;await submit?.(Object.fromEntries(new FormData(form)),form)}catch(err){form.querySelector('.error').textContent=err.message||'Unable to save.'}finally{if(b)b.disabled=false}};
 if(!dialog.open)dialog.showModal();dialog.scrollTop=0;
}
dialog.addEventListener('close',()=>{if(dialog.open)return;dialog.innerHTML='';batch=null;refreshDay();openPendingUpdates()});
const submit=(title='Save changes',left='')=>`<div class="actions">${left}<button class="primary" type="submit">${title}</button></div>`;
function save(msg='Changes saved'){
 if(handle){
 const data=structuredClone(state),h=handle;
 queued=queued.then(async()=>{let env=await Vault.seal(h,data);localStorage.setItem(storage,JSON.stringify(env));toast(msg)}).catch(()=>{toast('Could not save. Export an encrypted backup before leaving.');$('#saveStatus').textContent='Save failed · Export backup'});
 }else toast(demo?'Sample changed for this session. Open a plan to use your data.':'Session only · Choose Save plan to keep your changes.');
 dialog.close();render();
}
function navigate(p){metric='spend';wholeMonths=false;viewCount=100;page=p;filter='';q='';account='';period='month';selectedMerchant='';category='';render();window.scrollTo(0,0)}
const accounts=()=>[...new Set(state.transactions.map(t=>t.account))].sort();
const monthRows=m=>state.transactions.filter(t=>t.date.startsWith(m));
const project=(n=1,opts={},m=current)=>Forecast.project(state,m,n,{bonusCase,includeEstimatedBenefit,...opts});
function totals(m){let rows=monthRows(m),spend=sum(rows.filter(t=>expenses.includes(t.category))),deposits=-sum(rows.filter(t=>t.category==='Income')),f=project(1,{},m)[0],income=rows.some(t=>t.category==='Income')?deposits:f.net;
 let actualInvest=sum(rows.filter(t=>t.category==='Investments')),saved=m<current?actualInvest:f.goals+Math.max(f.investment,actualInvest);
 return {rows,spend,income,saved,available:income-saved-spend,planned:!rows.some(t=>t.category==='Income')}}
function calendar(){return `<div class="calendar">${iconBtn('prev','left','Previous month')}${btn('month',mName(month)+ic('chev',14),'','plain')}${iconBtn('next','right','Next month')}</div>`}
function limitsAt(m){
 const detail=Rolls.forMonth(state,m);
 return Object.fromEntries(expenses.map(k=>[k,detail[k].limit]));
}
function refreshDay(){
 const date=torontoToday();
 if(date===today||document.hidden||dialog.open)return;
 const latest=month===current;
 today=date;current=today.slice(0,7);
 if(latest)month=current;
 render()
}
globalThis.addEventListener?.('focus',refreshDay);
document.addEventListener('visibilitychange',refreshDay);
globalThis.setInterval?.(refreshDay,60000);
function render(){
 $('#header').innerHTML=`<div class="wrap head"><button class="brand plain" data-act="nav" data-val="Overview"><img alt="" src="mark.svg">Cove</button>
 <nav aria-label="Cove">${nav.map((n,i)=>btn('nav',n,n,(page===n||page==='Detail'&&n==='Budgets'?'active ':'')+'nav'+i,n)).join('')}${btn('menu',nav.indexOf(page)>3||page==='Transactions'&&globalThis.innerWidth<=490?page:'More','chev','moreNav')}</nav>
 <div class="tools">${btn('plan',`<span>${demo?'Demo plan':handle?'My plan':'Save plan'}</span>${ic('chev',14)}`,handle?'lock':'user','pill')}${handle?iconBtn('lock','lock','Lock now'):''}</div></div>`;
 const buttons={Weekly:'',Planning:'',Wealth:'',Insights:btn('detail','All spending','Budgets')+btn('advisorJump','AI coach','Insights','primary'),Overview:(demo?btn('open','Open plan','Income'):'')+btn('import','Import statement','upload')+btn('add','Add transaction','plus','primary'),Transactions:btn('import','Import statement','upload')+btn('add','Add transaction','plus','primary'),Budgets:btn('budgets','Edit budgets','edit','primary'),Goals:btn('goal','New goal','plus','primary'),Forecast:btn('event','Add change','plus','primary'),Income:(demo?'':btn('updates','Import updates','upload'))+btn('income','Edit income','edit','primary'),Detail:btn('add','Add transaction','plus','primary')};
 main.innerHTML=`<div class="wrap">${page==='Detail'?btn('back',backPage,'back','link back'):''}<div class="title"><div class="inline"><h1>${page==='Detail'?esc(category||'Spending'):page}</h1>${['Overview','Insights','Transactions','Budgets','Detail'].includes(page)?calendar():''}</div><div class="inline controls">${buttons[page]}</div></div>
 ${demo&&updateRequested&&!stored()?'<div class="notice">This browser has no saved plan. Open the link in the profile where you saved Cove, or open your plan first and choose Income → Import updates.</div>':''}
 ${!demo&&!handle?`<div class="notice">This plan is temporary. ${btn('protect','Save with a passphrase','lock','link')}</div>`:''}
 ${({Weekly:Weekly.view,Planning:()=>Payday.view()+BillWatch.view(),Wealth:Wealth.view,Overview:overview,Insights:insightsView,Transactions:transactions,Budgets:budgets,Goals:goals,Income:incomeView,Forecast:forecast,Detail:trendDetail})[page]()}</div>`;
 $('footer').innerHTML=`<div class="wrap row"><span>CAD · ${demo?'Sample data':handle?'Encrypted on this browser':'Session only'}</span>${btn('plan',demo?'Open your plan':'Plan & backups','lock','link','')}</div>`;
 $('footer button').id='saveStatus'; attachChart();if(page==='Detail')attachTrends();if(page==='Insights'){Questions.attach();Advisor.detect()}
}
function coveragePanel(){
 if(demo||!state.transactions.length)return '';
 const list=accounts(),missing=list.filter(a=>!state.transactions.some(r=>r.account===a&&r.date.startsWith(month)));
 return `<div class="coverage"><span>${ic('Income',17)} ${list.length} accounts · ${state.transactions.length.toLocaleString('en-CA')} records</span>
 ${btn('coverage',missing.length?'Partial month · Check coverage':'Account coverage', 'info','link')}</div>`
}
function coverageDialog(){
 const names=accounts();
 const marked=state.transactions.filter(t=>t.review||t.category==='Other');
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
 const [cat,focus]=data[0],lead=focus.drivers[0],cap=limitsAt(month)[cat],over=focus.current-cap;
 const hint=lead&&lead.delta>0?`<div class="notice focusTip"><span><strong>${esc(lead.name)}</strong> added ${money(lead.delta,true)} versus its average. ${state.budgets[cat]&&over>0?cat+' ran '+money(over,true)+' over your '+money(cap)+' limit.':cat+' was '+money(focus.delta,true)+' above average.'}</span>${btn('focusMerchant','See purchases'+ic('arrow',15),'','link',cat)}</div>`:'';
 return `<section class="section"><div class="row"><h2>Above your usual spending</h2>${link('All categories','Budgets')}</div>
 <p>Compared with the prior ${lookback} months where records exist. Select a category to check what changed.</p>${hint}
 <div class="signals">${data.map(([k,d])=>{let top=d.drivers[0];return btn('detail',`${badge(k)}<span class="grow"><strong>${k}</strong><small>${esc(top.name)} · ${delta(top.delta,true)}</small></span><b>${delta(d.delta)}</b>${ic('right',15)}`,'','plain signal',k)}).join('')}</div></section>`
}
function overview(){
 let t=totals(month),x=t.available,plan=Object.values(limitsAt(month)).reduce((a,b)=>a+b,0),remain=plan-t.spend;
 return `${coveragePanel()}<div class="grid">
 <section class="hero"><div class="heroTop"><div class="inline">${month<current&&t.planned?'Recorded spending':x<0?'Monthly shortfall':month<current?'Recorded surplus':demo?'Left to spend':'Estimated remainder'} ${iconBtn('math','info','How this is calculated')}</div>${iconBtn('hide',hidden?'hide':'eye','Toggle amounts in this card')}</div>
 <div class="big">${hidden?'•••••':money(month<current&&t.planned?t.spend:Math.abs(x),true)}</div>
 <div class="subhero">${!t.rows.length?'No transactions recorded this month':!plan&&!Object.values(state.budgets).some(Boolean)?'Add category budgets to track your spending':hidden?'Monthly budget':money(Math.abs(remain),true)+(remain>=0?' left in your spending budget':' above your spending budget')}</div>
 <div class="heroStats">${[[month<current&&t.planned?'Purchases':t.planned?'Planned income':'Income',month<current&&t.planned?sum(t.rows.filter(r=>expenses.includes(r.category)&&r.amount>0)):t.income,'down',month<current&&t.planned?'Transactions':'Income'],[month<current&&t.planned?'Credits':'Spending',month<current&&t.planned?-sum(t.rows.filter(r=>expenses.includes(r.category)&&r.amount<0)):t.spend,'up','Transactions'],[month<current?'Invested':'Goals & investing',t.saved,'Goals','Goals']].map(([l,v,i,p])=>btn('nav',`<small>${ic(i,16)}${l}</small><strong>${hidden?'••••':money(v,true)}</strong>`,'','plain',p)).join('')}</div></section>
 ${donut(t)}${chartPanel(range,true)}${goalPanel(true)}
 </div>
 <div class="deskGrid">${Payday.summary()}${Weekly.summary()}${Wealth.summary()}${BillWatch.summary()}</div>
 <div class="reviewLink">${badge('Insights')}<span class="grow"><strong>What drove your spending?</strong><small>Explore monthly trends, compare categories and test a spending cut.</small></span>${link('See insights','Insights')}</div>${checkPanel()}${changesCard()}
 <section class="section"><div class="row"><h2>Recent transactions</h2>${link('View all','Transactions')}</div>${table(t.rows,5)}</section>`
}
function donut(t){
 let parts=expenses.map(k=>[k,sum(t.rows.filter(r=>r.category===k))]).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]);
 if(parts.length>5)parts=[...parts.slice(0,4),['All others',parts.slice(4).reduce((a,b)=>a+b[1],0)]];
 let offset=0,total=parts.reduce((a,r)=>a+r[1],0);
 return `<section><div class="row"><h2>Spending by category</h2>${link('View all','Budgets')}</div>
 ${!parts.length?empty('Add a transaction or import your statements to see the breakdown.')+btn('import','Import statement','upload','link'):`<div class="breakdown"><button class="ring plain" data-act="detail" aria-label="Explore all spending">
 <svg viewBox="0 0 126 126">${parts.map(([c,v])=>{let p=v/total*100,start=offset;offset+=p;return `<circle cx="63" cy="63" r="53" pathLength="100" transform="rotate(-90 63 63)" fill="none" stroke="${color[c]||'#d8e0de'}" stroke-width="16" stroke-dasharray="${parts.length===1?100:Math.max(.1,p-1.05)} 100" stroke-dashoffset="${-start}" data-act="detail" data-val="${c}"><title>${c} · ${money(v,true)}</title></circle>`}).join('')}</svg>
 <span><small>Spent</small><b>${money(t.spend)}</b></span></button>
 <div class="legend">${parts.map(([c,v])=>btn('detail',`<span><i style="background:${color[c]||'#d8e0de'}"></i>${c}</span><b>${money(v)}</b>${ic('right',14)}`,'','plain',c)).join('')}</div></div>`}</section>`}


const ranges=[[3,'3 months'],[6,'6 months'],[12,'12 months'],[24,'2 years'],[60,'5 years']];
let chartData=[];
function chartPanel(n,compact=false){
 const plan=project(n,{events:scenario,spending:compact?'budget':spending}),base=project(n,{events:false,spending:compact?'budget':spending});
 chartData=plan;const last=plan.at(-1),diff=last.cash-base.at(-1).cash;
 const set=[state.cash,...plan.map(x=>x.cash),...base.map(x=>x.cash)];
 let hi=Math.max(...set,1),lo=Math.min(...set,0),unit=Math.pow(10,Math.floor(Math.log10((hi-lo)/4))),step=[1,1.5,2,2.5,3,4,5,6,8,10].map(i=>i*unit).find(i=>i>=(hi-lo)/4);
 const floor=Math.floor(lo/step)*step,ticks=Math.ceil((hi-floor)/step),y=v=>12+144*(1-(v-floor)/(ticks*step)),x=i=>i*560/(n-1);
 const line=p=>p.map((r,i)=>`${i?'L':'M'}${x(i)} ${y(r.cash)}`).join(' ');
 const label=v=>Math.abs(v)>=1000?(v<0?'−':'')+'$'+Number((Math.abs(v)/1000).toFixed(2))+'k':money(v,v!==Math.round(v));
 const mainLine=line(plan);
 return `<section class="chart"><div class="row"><h2>Cash forecast</h2>${select(compact?'range':'horizon',ranges,n,'Forecast horizon')}</div>
 <div class="chartsum"><b class="amount" id="projected">${money(last.cash)}</b><span id="projectedDate">by ${mName(last.month,true)}</span></div>
 <div class="plot"><div class="yaxis">${Array.from({length:ticks+1},(_,i)=>`<span style="top:${y(floor+i*step)}px">${label(floor+i*step)}</span>`).join('')}</div>
 <div class="curves"><svg viewBox="0 0 560 168" preserveAspectRatio="none" role="img" aria-label="Monthly cash after all planned spending and contributions">
 <defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#73c8a7" stop-opacity=".42"/><stop offset="1" stop-color="#b2e2ce" stop-opacity=".06"/></linearGradient></defs>
 ${Array.from({length:ticks+1},(_,i)=>`<path d="M0 ${y(floor+i*step)}h560" stroke="#dfe6e3" stroke-dasharray="4 4"/>`).join('')}
 <path d="${mainLine}L560 156H0Z" fill="url(#fade)"/>
 ${diff?`<path d="${line(base)}" fill="none" stroke="#a0aeaa" stroke-width="2" stroke-dasharray="6 5"/>`:''}
 <path d="${mainLine}" fill="none" stroke="#16846c" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
 </svg>
 ${plan.map((r,i)=>`<button class="point ${i===n-1?'highlight':''}" style="left:${x(i)/5.6}%;top:${y(r.cash)}px" data-i="${i}" aria-label="${mName(r.month)} ${money(r.cash,true)}"></button>`).join('')}
 <div class="xticks">${Array.from({length:Math.min(6,n)},(_,j)=>Math.round(j*(n-1)/(Math.min(6,n)-1))).map(i=>`<small style="left:${x(i)/5.6}%">${mName(plan[i].month,true).split(' ')[0]}${n>12?" ’"+plan[i].month.slice(2,4):''}</small>`).join('')}</div></div></div>
 <div class="row chartfoot"><div class="keys"><span>Plan</span>${diff?'<span>Without changes</span>':''}</div>${compact?link('See forecast','Forecast'):''}</div></section>`
}
function attachChart(){
 let el=$('.curves');if(!el)return;
 function show(i){let r=chartData[i];$('#projected').textContent=money(r.cash);$('#projectedDate').textContent='by '+mName(r.month,true);el.querySelectorAll('.point').forEach((b,j)=>b.classList.toggle('highlight',i===j))}
 el.onpointermove=e=>{const b=el.getBoundingClientRect();show(Math.max(0,Math.min(chartData.length-1,Math.round((e.clientX-b.left)/b.width*(chartData.length-1)))))};
 el.onpointerleave=()=>show(chartData.length-1);el.onfocusin=e=>show(+e.target.dataset.i);
}
function goalPanel(compact=false){
 const plan=project()[0];
 return `<section><div class="row"><h2>Savings goals</h2>${compact?link('View all','Goals'):btn('goal','New goal','plus','link')}</div>
 <div class="goalList">${state.goals.slice(0,compact?3:undefined).map((g,i)=>{
 const pct=g.target?Math.round(g.saved/g.target*100):0,a=plan.contributions[i].amount,col={travel:'#227b68',investment:'#8375bf',savings:'#e7965f'}[g.type];
 const left=g.deadline?(Number(g.deadline.slice(0,4))-Number(current.slice(0,4)))*12+Number(g.deadline.slice(5,7))-Number(current.slice(5))+1:Infinity;
 const gap=left<=0?g.target-g.saved:g.monthly&&g.target?g.target-g.saved-left*g.monthly:0;
 return btn('goal',badge({travel:'Travel',investment:'Forecast',savings:'savings'}[g.type],col)+`<div class="grow"><div class="row"><strong>${esc(g.name)}</strong><span>${g.target?pct+'%':'Ongoing'}</span></div>
 ${g.target?bar(pct,col):''}<div class="row"><small>${money(g.saved)}${g.target?' of '+money(g.target):' saved'}</small><small>${g.deadline?mName(g.deadline.slice(0,7),true):money(a)+'/mo'}</small></div>
 ${compact?'':`<p class="${gap>.005?'bad':''}">${money(a,true)} planned this month · ${gap>.005?money(gap,true)+' short at deadline':g.target<=g.saved&&g.target?'Funded':g.deadline?'Due '+dateLabel(g.deadline):'Recurring'}</p>`}</div>`,'','plain goal',g.id)
 }).join('')||empty('Set a trip target or plan an investment contribution.')}</div>${state.goals.length?'':btn('goal','Add goal','plus','link')}</section>`
}
const stat=(l,v,cls='')=>`<div class="stat"><small>${l}</small><b class="${cls}">${v}</b></div>`;
function goals(){
 const f=project()[0];
 return `<div class="grid">${goalPanel()}<section><h2>Monthly plan</h2><div class="stats">${stat('To save',money(f.goals,true))}${stat('To invest',money(f.investment,true))}</div>
 <p>After your budgets and contributions, you have <strong>${money(f.free,true)}${f.free<0?' in shortfall':' left'}</strong> in ${mName(current)}.</p>
 <p>Amounts are set aside through the deadline month, including that month. For an early departure, use the date you need the money ready.</p><p>Update saved amounts as you contribute. Importing a transfer does not change goal progress or move money.</p>${link('Review forecast','Forecast')}</section></div>`
}
function table(rows,n=Infinity){
 return rows.length?`<div class="txs">${[...rows].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,n).map(t=>`<div class="tx">
 <button class="plain" data-act="edit" data-val="${esc(t.id)}">${badge(t.category)}<span><strong>${esc(t.description)}</strong><small>${dateLabel(t.date)} · ${esc(t.account)}${t.review?' · Review':''}</small></span></button>
 ${btn('detail',esc(t.category),'','chip',t.category)}<button class="plain value ${t.amount<0?'good':''}" data-act="edit" data-val="${esc(t.id)}">${t.amount<0?'+':''}${money(Math.abs(t.amount),true)} ${ic('right',14)}</button></div>`).join('')}</div>`:empty('No matching transactions.')
}
const accountFilter=()=>select('account',[['','All accounts'],...accounts()],account,'Account');
function filtered(){return state.transactions.filter(t=>(period==='review'?t.review||t.category==='Other':period==='all'||t.date.startsWith(month))&&(!account||account===t.account)&&(!filter||filter===t.category)&&(!q||[t.description,t.category,t.account,t.date].join(' ').toLowerCase().includes(q.toLowerCase())))}
function result(){let rows=filtered();return `<div class="row strip"><span>${rows.length} transactions</span><strong>${money(sum(rows.filter(t=>expenses.includes(t.category))),true)} spent</strong></div>${table(rows,viewCount)}${rows.length>viewCount?btn("more","Show more transactions","chev","link"):""}`}
function transactions(){
 return `<section><div class="filters"><label class="search">${ic('search')}<input id="query" value="${esc(q)}" aria-label="Search transactions" placeholder="Search transactions"></label>${select('period',[['month',mName(month,true)],['all','All dates'],['review','Needs review']],period,'Dates')}${accountFilter()}${select('filter',[['','All categories'],...cats],filter,'Category')}</div><div id="result">${result()}</div></section>`
}
const compare=(cat)=>Drivers.compare(state.transactions,month,cat,trendOptions());
function budgets(){
 const limits=Rolls.forMonth(state,month);
 let data=expenses.map(c=>[c,compare(c)]).sort((a,b)=>b[1].current-a[1].current),total=Object.values(limits).reduce((a,b)=>a+b.limit,0),all=compare('');
 return `<section><div class="row"><h2>Monthly budgets</h2>${btn('detail','Explore all spending'+ic('arrow',16),'','link')}</div>
 <div class="stats">${stat('Spent',money(all.current,true))}${stat('Budget',money(total))}${stat('Remaining',money(total-all.current,true),total<all.current?'bad':'good')}</div>
 <div class="row reviewToolbar"><h2>Compare categories</h2>${rangeButtons()}</div>
 <p>Choose a category to see the merchants and purchases behind the change. ${month===current?'Averages compare the same days of prior months.':''}</p>
 <div class="budget labels"><span>Category</span><span>Spent / Limit</span><span>Prior average</span><span>Change</span></div>
 ${data.map(([c,d])=>{let {base,carry,limit}=limits[c];return btn('detail',`<strong>${badge(c)}${c}</strong><div>${money(d.current,true)} <small>/ ${base?money(limit,true):'Unset'}${carry?' · '+delta(carry,true)+' rolled':''}</small>${bar(limit?d.current/limit*100:base&&d.current>0?100:0,base&&d.current>limit?'#db805a':color[c])}</div><span>${d.months.length?money(d.average,true):'—'}</span><span class="${d.delta>0?'bad':'good'}">${d.months.length?delta(d.delta,true):'—'} ${ic('right',14)}</span>`,'','budget plain',c)}).join('')}</section>${Rolls.view()}`
}
const changeClass=d=>d>0?'bad':d<0?'good':'';
function incomeView(){
 const s=state;
 return `<div class="grid"><section><h2>Compensation</h2>
 ${[['Annual base salary',money(s.salary)],['Base pay kept',+s.rate.toFixed(2)+'%'],['Monthly take-home estimate',money(s.salary*s.rate/1200,true)],['Recurring bonus'+(s.bonus?' · '+mName(current.slice(0,4)+'-'+String(s.bonusMonth).padStart(2,'0')).split(' ')[0]:''),s.bonus?money(s.bonus):'None'],['Bonus kept',s.bonusRate+'%'],['Opening cash · '+mName(current,true),money(s.cash,true)]].map(([l,v])=>`<div class="row entry"><span>${l}</span><b>${v}</b></div>`).join('')}
 <p>Use the share you keep after deductions. Income is smoothed across 12 months. Imported deposits replace planned income on Overview for that month.</p>${link('See forecast','Forecast')}</section>${eventList()}</div>`
}
function forecast(){
 const hist=Forecast.history(state,current);if(!hist.months.length)spending='budget';
 const plan=project(horizon,{events:scenario,spending}),base=project(horizon,{events:false,spending}),f=plan[0],change=plan.at(-1).cash-base.at(-1).cash,low=plan.find(x=>x.cash<0);
 return `<div class="grid">${chartPanel(horizon)}<section><h2>Scenario</h2><label>Monthly spending${select('spending',[['budget','Category budgets'],...(hist.months.length?[['history','Recent spending · '+money(hist.average)+'/mo']]:[])],spending,'Spending basis')}</label>
 ${scenarioTools(plan)}
 <p>${delta(change,true)} in cash by ${mName(plan.at(-1).month,true)} compared with base pay and any recurring bonus. Scenario choices reset when you reopen the plan.</p>
 ${spending==='history'?`<p>Based on ${hist.months.map(m=>mName(m,true)).join(', ')}. Missing accounts and partial months can understate costs.</p>`:''}
 ${low?`<div class="notice bad">Cash goes negative in ${mName(low.month)}.</div>`:''}${link('Edit pay & benefits','Income')}</section></div>${timeline(plan)}
 <section class="section"><h2>Monthly breakdown</h2><p>Starting with ${money(state.cash,true)} of unallocated cash on the first of ${mName(current)}. Each full month adds projected take-home pay and deducts spending, savings and investments. Net bonuses are included in pay. Gym credits reduce spending and are shown separately for reference. No investment returns assumed.</p>
 <div class="scroll"><table><thead><tr>${['Month','Take-home','Net bonus','Net spending','Gym credit','Goals','Invested','Left over','Cash'].map(l=>'<th>'+l+'</th>').join('')}</tr></thead><tbody>
 ${plan.map(r=>`<tr><td>${mName(r.month,true)}</td>${['net','bonus','spend','benefit','goals','investment','free','cash'].map(k=>`<td class="${r[k]<0?'bad':''}">${money(r[k],true)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`
}
function incomeForm(){
 let s=state;
 modal('Income & opening cash',`<div class="fields">${num('salary','Annual gross salary',s.salary)}${num('rate','Take-home (%)',s.rate)}${num('bonus','Recurring gross bonus',s.bonus)}<label>Bonus month${select('bonusMonth',Array.from({length:12},(_,i)=>[i+1,new Date(2026,i,1).toLocaleString('en',{month:'long'})]),s.bonusMonth,'Bonus month')}</label>${num('bonusRate','Bonus take-home (%)',s.bonusRate)}${num('cash','Available at month start',s.cash,'required')}</div>
 <p>For biweekly pay, divide a normal net cheque × 26 by salary and multiply by 100. Rates are estimates. Exclude money already saved toward goals from opening cash.</p>${submit()}`,v=>{
 if(v.rate>100||v.bonusRate>100)throw Error('Enter percentages from 0 to 100.');
 for(let k of Object.keys(v))s[k]=+v[k];save()
 })
}
function itemForm(kind,id){
 const list=state[{goal:'goals',event:'events',edit:'transactions'}[kind]],old=list.find(t=>t.id===id),o=old||{},header={goal:'goal',event:'pay or benefit change',edit:'transaction'}[kind];
 let body='';
 if(kind==='goal') body=`${field('name','Goal or account name',o.name,'text','required maxlength="70"')}<label>Goal type${select('type',[['travel','Trip'],['investment','Investment account'],['savings','Savings']],o.type,'Goal type')}</label>
 <div class="fields">${num('target','Target amount',o.target??0)}${num('saved','Already saved',o.saved??0)}${num('monthly','Monthly contribution',o.monthly??0)}${field('deadline','Save by',o.deadline,'date','')}</div>
 <p>Enter 0 per month to split the remaining target through the deadline month. For ongoing investments, set the target to 0 and leave the date blank.</p>`;
 if(kind==='event') body=`<label>Change${select('type',[['raise','Raise · percentage increase'],['promotion','Promotion · new annual salary'],['bonus','One-time gross bonus'],['benefit','Gym reimbursement']],o.type,'Change type')}</label>
 ${field('month','Effective month',o.month||current,'month')}<div id="eventAmount">${amountFields(o.type||'raise',o)}</div>`;
 if(kind==='edit') body=`${o.review?`<div class="notice">${esc(o.review)}. Check this entry and save to mark reviewed.</div>`:''}${field('description','Merchant or description',o.description,'text','required maxlength="300"')}
 <div class="fields">${field('date','Transaction date',o.date||(month===current?today:month+'-01'),'date')}${num('amount','Amount (CAD)',Math.abs(o.amount)||'','min=".01" required')}
 <label>Direction${select('direction',[['1','Money out'],['-1','Money in / refund']],o.amount<0?-1:1,'Direction')}</label>
 <label>Category${select('category',cats,o.category||category||filter||'Other','Category')}</label></div>
 ${field('account','Account nickname',o.account||account||'Manual','text','list="names" required maxlength="80"')}<datalist id="names">${options(accounts())}</datalist>
 <label class="check"><input type="checkbox" name="rule">Use this category for this merchant, including future imports</label>
 <p>Mark card payments as Transfers. Refunds should use the original spending category.</p>`;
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
 item.amount=Math.round(item.amount*100)/100*(v.category==='Income'?-1:+v.direction);
 if(v.rule){let name=Drivers.merchant(item.description);state.rules=state.rules.filter(r=>r.name!==name);state.rules.push({name,category:v.category});for(const t of list)if(Drivers.merchant(t.description)===name)t.category=v.category}
 delete item.direction;delete item.rule;
 month=item.date.slice(0,7);if(page==='Transactions'){filter='';account='';q=''}
 }
 if(old)list[list.indexOf(old)]=item;else list.push(item);save()
 });
 if(kind==='edit'){
 const cat=dialog.querySelector('#category'),dir=$('#direction');cat.onchange=()=>{if(cat.value==='Income')dir.value='-1'};
 }
 if(kind==='event')$('#type').onchange=e=>$('#eventAmount').innerHTML=amountFields(e.target.value,e.target.value===o.type?o:{});
 if(old)dialog.querySelector('[data-act=delete]').onclick=()=>modal('Delete '+header+'?',`<p>This will remove the selected ${header} from your plan.</p>${submit('Delete',btn('close','Cancel'))}`,()=>{list.splice(list.indexOf(old),1);save('Deleted')});
}
function budgetForm(){
 modal('Monthly spending limits',`<p>Use 0 for categories without a budget. Forecasts use base limits. Rollover amounts only affect spending budgets and recalculate when you edit a limit.</p><div class="fields">${expenses.map(k=>num(k,k,state.budgets[k])).join('')}</div>${submit()}`,v=>{expenses.forEach(k=>state.budgets[k]=+v[k]);save()})
}
function importForm(){
 modal('Import statements',`<p>Use transaction exports from one account at a time. Files are read on this device. Leave out full account numbers.</p>
 <div class="banklinks"><a href="https://easyweb.td.com/" target="_blank" rel="noopener noreferrer">TD EasyWeb ↗</a><a href="https://www.americanexpress.com/en-ca/account/login" target="_blank" rel="noopener noreferrer">Amex Canada ↗</a></div><p>Sign in at the bank and export account activity as CSV. Return here and select those files. Cove never asks for your bank password.</p>
 <label>CSV, TSV, OFX or QFX<input type="file" name="file" accept=".csv,.tsv,.ofx,.qfx,.txt" multiple required></label>
 ${field('account','Account nickname',account,'text','placeholder="e.g. Amex Cobalt" list="names" required maxlength="80"')}<datalist id="names">${options(demo?[]:accounts())}</datalist>
 <div class="fields"><label>Format${select('format',[['auto','Detect automatically'],['amex','American Express'],['td','TD split columns'],['bank','Negative purchases'],['card','Positive purchases']],'auto','Format')}</label><label>Date order${select('order',[['auto','Detect automatically'],'MDY','DMY','YMD'],'auto','Date order')}</label></div>
 <p>Keep the same nickname to flag duplicates. PDF statements must first be exported as transaction data. ${demo?'Importing will start a clean plan without sample data.':''}</p>${submit('Review transactions')}`,async(v,f)=>{
 let rows=[],warnings=new Set(),skipped=0,existing=demo?[]:state.transactions;
 for(let file of f.elements.file.files){
 if(file.size>12000000||/\.pdf$/i.test(file.name))throw Error('Choose a transaction export under 12 MB.');
 let res=Importer.parse(await file.text(),{account:v.account.trim(),format:v.format,dateOrder:v.order});
 let prior=[...existing,...rows];
 const stamp=r=>JSON.stringify([r.account.trim().toLowerCase(),r.date,Math.round(r.amount*100)]);
 const possible=new Set(prior.map(stamp));
 let flags=Importer.flagDuplicates(res.rows,prior);
 for(let j=0;j<flags.length;j++)if(!flags[j]&&possible.has(stamp(res.rows[j]))){flags[j]=true;warnings.add('Some records match a date, amount and account with a different description. Check those matches for separate purchases.')}
 for(let [i,r] of res.rows.entries()){r.id=uid();r.dup=flags[i];r.category=(!demo&&state.rules.find(rule=>rule.name===Drivers.merchant(r.description))?.category)||autoCat(r);rows.push(r)}
 res.warnings.forEach(x=>warnings.add(x));skipped+=res.skipped;
 }
 if(!rows.length)throw Error('No transactions recognized. Check the file type and date order.');
 batch=rows;review([...warnings],skipped)
 })
}
function autoCat(r){return /\b(lcbo|beer hall|nightclub|bar|pub|cocktails?|brewery|social|tavern)\b/i.test(r.description)?'Social':r.category}
function review(warnings,skipped){
 const dup=batch.filter(t=>t.dup).length;
 modal('Check your transactions',`<p>${batch.length} found · ${dup} likely duplicates unchecked · ${skipped} skipped. Positive amounts are purchases. Negative amounts are credits.</p>
 ${warnings.length?`<div class="notice">${esc(warnings.join(' '))}</div>`:''}
 <div class="preview">${batch.map((r,i)=>`<div class="previewRow"><input type="checkbox" aria-label="Include row ${i+1}" name="r${i}" ${r.dup?'':'checked'}><span>${esc(r.description)}<small>${esc(r.date)}${r.dup?' · Possible duplicate':''}</small></span><b>${money(r.amount,true)}</b>${select('c'+i,cats,r.category,'Category for row '+(i+1))}</div>`).join('')}</div>
 ${submit('Import selected',btn('import','Back','back','link'))}`,v=>{
 const rows=batch.filter((r,i)=>{r.category=v['c'+i];delete r.dup;return v['r'+i]});
 if(!rows.length)throw Error('Choose at least one row.');
 if(demo){state=blank();demo=false}
 delete state.landing;
 state.transactions.push(...rows);month=rows.map(t=>t.date.slice(0,7)).sort().at(-1);navigate('Transactions');save('Imported '+rows.length+' rows')
 },true)
}


function validate(data){
 const s=blank(),valid=(x)=>Number.isFinite(x)&&Math.abs(x)<1e12;
 const check=b=>{if(!b)throw Error('Invalid Cove plan. Check your file.')};
 const isMonth=x=>/^(19|20|21)\d\d-(0[1-9]|1[0-2])$/.test(x),date=x=>typeof x==='string'&&x.length===10&&isMonth(x.slice(0,7))&&/^\d{4}-\d\d-\d\d$/.test(x)&&!isNaN(Date.parse(x));
 const str=x=>typeof x==='string'&&x.length<=600;
 for(let key of ['cash','salary','rate','bonus','bonusRate','bonusMonth']){check(valid(data[key]));s[key]=data[key]}
 for(let k of expenses){check(valid(data.budgets[k]??0));s.budgets[k]=data.budgets[k]??0}
 check(s.bonusMonth>=1&&s.bonusMonth<=12&&Number.isInteger(s.bonusMonth));
 for(let k of ['events','goals','transactions','rules']){
 check(Array.isArray(data[k]));
 for(let v of data[k]){
 if(k==='transactions')check(date(v.date)&&valid(v.amount)&&str(v.description)&&str(v.account)&&cats.includes(v.category));
 if(k==='goals')check(str(v.name)&&['travel','investment','savings'].includes(v.type)&&[v.saved,v.monthly,v.target].every(valid)&&(!v.deadline||date(v.deadline)));
 if(k==='events')checkEvent(v);
 if(k==='rules')check(str(v.name)&&cats.includes(v.category));
 s[k].push({...v,id:uid()})
 }}
 for(const [k,mod] of Object.entries(modules))s[k]=mod.validate(data[k]);
 if(str(data.note))s.note=data.note;
 if(typeof data.landing==='string'&&isMonth(data.landing))s.landing=data.landing;
 return s
}
function planMenu(){
 modal('Your plan',`<p>${demo?'You’re viewing fictional sample data. Start fresh or open a Cove plan file.':handle?'Your plan is encrypted in this browser and locks after 15 minutes of inactivity. Export a backup before changing devices or clearing site data.':'This plan only lasts until you close or refresh the page. Set a passphrase to keep it.'}</p>
 <div class="choices">
 ${!demo&&!handle?btn('protect','Save with a passphrase','lock','primary'):''}
 ${handle?btn('export','Export encrypted backup','down')+btn('lock','Lock now','lock'):''}
 ${!handle&&stored()?btn('unlock','Unlock saved plan','lock','primary'):''}
 ${!demo?btn('updates','Import updates','upload'):''}
 ${btn('open','Open plan file','upload',demo?'primary':'')}
 ${demo?btn('fresh','Start an empty plan','plus'):''}
 ${!demo&&!handle?btn('discard','Discard session and view demo','','link bad'):''}
 </div><p>No bank login is stored. Transactions stay in this tab unless you save a plan or export a backup. A forgotten passphrase cannot be recovered.</p>`)
}
function protect(){
 const existing=stored();
 modal('Save on this browser',`<p>Choose a unique passphrase. Keep it separate from your bank password. You will need it to unlock your plan and backups.</p>${passwordFields()}
 ${existing?'<label class="check"><input type="checkbox" required>Replace the saved plan in this browser. I have backed it up.</label>':''}
 ${submit('Save & encrypt')}`,async v=>{
 if(v.password!==v.confirm)throw Error('Passphrases must match.');
 let key=await Vault.create(v.password),env=await Vault.seal(key,state);localStorage.setItem(storage,JSON.stringify(env));handle=key;resetLock();dialog.close();render();toast('Plan encrypted on this browser')
 })
}
function passwordFields(){return field('password','New passphrase · at least 12 characters','','password','minlength="12" autocomplete="new-password" required')+field('confirm','Confirm passphrase','','password','autocomplete="new-password" required')}
let lockTimer;
function resetLock(){
 clearTimeout(lockTimer);
 if(handle)lockTimer=setTimeout(lockPlan,15*60*1000);
}
for(const evt of ['pointerdown','keydown','scroll']) document.addEventListener(evt,resetLock,{passive:true});
function loadPlan(data,h,landing){
 state=data;demo=false;handle=h;resetLock();month=landing||data.landing||current;scenario=true;includeEstimatedBenefit=false;bonusCase='mid';horizon=range=24;spending='budget';lookback=3;dialog.close();if(!reportShortcut())navigate('Overview')
}
function unlock(env=JSON.parse(stored()),restore=false){
 modal(restore?'Open encrypted backup':'Unlock your plan',`${updateRequested&&!restore?'<p>After unlocking, choose your update file to review the new pay and benefit entries.</p>':''}${field('password','Passphrase','','password','autocomplete="current-password" required')}${submit('Unlock',btn('close','Cancel'))}`,async v=>{
 let obj;try{obj=await Vault.open(env,v.password)}catch{throw Error('Check your passphrase and backup file.')}
 loadPlan(validate(obj.data),restore?null:obj.handle)
 })
}
async function lockPlan(){await queued;location.reload()}
function openPlan(){
 modal('Open plan file',`<p>Choose a Cove starter file or encrypted backup. Bank exports go under Import statement.</p><label>Plan file<input type="file" name="file" accept=".json,.cove" required></label>
 ${demo?'':'<label class="check"><input type="checkbox" required>Switch away from this plan. Unsaved changes will be lost.</label>'}${submit('Open plan')}`,async v=>{
 if(v.file.size>20000000)throw Error('Choose a file under 20 MB.');
 let obj;try{obj=JSON.parse(await v.file.text())}catch{throw Error('Choose a valid Cove plan file.')}
 if(obj.cove===1)return unlock(obj,true);
 let data=validate(obj);
 const latest=data.transactions.map(r=>r.date.slice(0,7)).sort().at(-1);
 loadPlan(data,null,data.landing||latest);toast('Opened on this device · Save with a passphrase to keep it')
 })
}
function chooseMonth(){
 const months=[...new Set(state.transactions.map(t=>t.date.slice(0,7)))].sort().reverse();
 modal('Choose month',`${field('month','Month',month,'month','min="1900-01" max="2199-12" required')}${submit('View month',btn('goto','This month','','link',current))}
 <p>Months with transactions</p><div class="choices dates">${months.map(m=>btn('goto',mName(m,true),'','',''+m)).join('')}</div>`,v=>goMonth(v.month))
}
function goMonth(m){viewCount=100;dialog.close();month=m;period='month';selectedMerchant='';render()}
function drill(c){
 if(c==='All others'){navigate('Budgets');return}
 if(c&&!expenses.includes(c)){navigate('Transactions');filter=c;render();return}
 if(page!=='Detail')backPage=page;
 metric='spend';wholeMonths=false;page='Detail';category=c;selectedMerchant='';render();window.scrollTo(0,0)
}
document.addEventListener('click',async e=>{
 const el=e.target.closest('[data-act]');if(!el)return;
 let {act:a,val:v=''}=el.dataset;
 for(const [k,mod] of Object.entries({...modules,weekly:Weekly}))if(a.startsWith(k))return mod.act(a,v);
 switch(a){
 case 'menu':modal('Go to',`<div class="deskMenu">${nav.map((n,i)=>btn('nav',n,n,page===n?'active':'',n)).join('')}</div>`);break;
 case 'nav':if(dialog.open)dialog.close();navigate(v);break;
 case 'advisorJump':document.getElementById('advisor')?.scrollIntoView({behavior:'smooth'});break;
 case 'advisorTab':Advisor.choose(v);break;
 case 'advisorApply':Advisor.target();break;
 case 'advisorDevice':await Advisor.generate();break;
 case 'advisorSetup':Advisor.setup();break;
 case 'advisorDetail':dialog.close();drill(v);break;
 case 'back':navigate(backPage);break;
 case 'window':if(timeWindows.includes(+v)){lookback=+v;selectedMerchant='';render();main.querySelector('.periods [aria-pressed=true]')?.focus?.({preventScroll:true})}break;
 case 'trendMonth':case 'dayRows':case 'weekday':chartRows(a,v);break;
 case 'heat':{const [cat,m]=v.split('|');month=m;drill(cat);break}
 case 'flow':showFlow(v);break;
 case 'idea':compareIdea(v);break;
 case 'askAI':await coachPreview();break;
 case 'prev':case 'next':goMonth(add(month,a==='prev'?-1:1));break;
 case 'goto':goMonth(v);break;
 case 'month':chooseMonth();break;
 case 'hide':hidden=!hidden;render();break;
 case 'math':modal('How it works',`<p>Income minus spending and goal contributions gives the amount left. This is a planning estimate, not a bank balance.</p><p>Recorded deposits replace estimated pay for that month. Card payments and transfers are excluded. Refunds reduce spending. Current and future months reserve planned goals and the larger of planned or recorded investments. Past months include recorded investments only.</p><p>The spending budget is the sum of category limits. The forecast starts in ${mName(current)}, independent of the month selected here.</p>`);break;
 case 'detail':if(dialog.open)dialog.close();drill(v);break;
 case 'updates':importUpdates();break;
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
 case 'unlock':unlock();break;
 case 'lock':await lockPlan();break;
 case 'discard':modal('Discard this session?',submit('Discard changes',btn('close','Cancel')),()=>location.reload());break;
 case 'export':{
 await queued;
 const data=await Vault.seal(handle,state);
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));a.download='Cove-'+today+'.cove';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);break;
 }
 }
});
main.onchange=e=>{
 let v=e.target.value;
 switch(e.target.id){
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
 if(e.target.id==='query'){q=e.target.value;$('#result').innerHTML=result()}};
if(!reportShortcut())render();if(stored())unlock();

