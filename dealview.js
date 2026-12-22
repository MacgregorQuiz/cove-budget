(() => {
 'use strict';
 const groups={Groceries:'Groceries',Dining:'Dining',Shopping:'Shopping',Cards:'Rewards',Travel:'Travel',Entertainment:'Entertainment'};
 const tabs={best:'For you',all:'All deals',local:'PRESTO Perks',pinned:'Saved'};
 let tab='best',search='',filter='',feed=null,fetching=false,failed=false;
 function reset(){tab='best';filter='';search=''}
 const fmt=n=>money(n,true);
 const review=()=>Deals.review(state,today);
 const saved=()=>state.deals.history.filter(x=>x.date.startsWith(current)&&x.date<=today).reduce((n,x)=>n+x.cents,0)/100;
 const outbound=(url,caption)=>`<a href="${esc(url)}" class="offerOut" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${esc(caption)} ${ic('up',15)}</a>`;
 const perkURL='https://www.prestocard.ca/en/perks-offers/perks';
 const linkButton=(a,label,v='')=>btn(a,label+ic('arrow',15),'','link',v);
 const glyph=d=>`<i class="offerIcon tone${d.group}">${ic(groups[d.group]||'Deals',21)}</i>`;
 const badgeFor=d=>d.why==='merchant'?'Merchant match':d.why==='card'?'Possible card benefit':d.why==='category'?'Category match':'Canadian offer';
 function pin(d){
  const on=state.deals.pins.includes(d.id);
  return `<button class="icon dealPin ${on?'pinned':''}" type="button" data-act="dealPin" data-val="${d.id}" aria-pressed="${on}" aria-label="${on?'Unsave':'Save'} ${esc(d.brand)} · ${esc(d.title)}" title="${on?'Remove from saved':'Save for later'}">${ic('bookmark',19)}</button>`;
 }
 function card(d,compact=false){
  return `<article class="offerCard tone${d.group} ${compact?'miniOffer':''}">
   ${pin(d)}
   ${btn('dealOpen',`<span class="offerBrand">${glyph(d)}<span>${esc(d.brand)}</span></span>
     <strong>${esc(d.title)}</strong>
     <span class="offerBottom"><span>${esc(d.expires?`Until ${dateLabel(d.expires)}`:badgeFor(d))}</span>${ic('arrow',16)}</span>`,'','plain offerTap',d.id)}
   </article>`;
 }
 function teaser(){
  const m=review(), used=new Set();
  const best=m.programs.filter(p=>p.why);
  const selection=(best.length>=3?best:m.programs).filter(p=>{
   if(used.has(p.brand))return false;
   used.add(p.brand);return true
  }).slice(0,3);
  return `<div class="dealsPeek"><div class="row">
    <h2>${best.length>=3?'Deals for you':'Deal finder'}</h2>${link('See all deals','Deals')}</div>
    <div class="offerGrid">${selection.map(d=>card(d,true)).join('')}</div>
    ${m.notices.length?notice(m.notices[0],0):''}</div>`;
 }
 function notice(n,i){
  const value=n.kind==='bill'?`${fmt(n.delta)} above the previous two-month average`:'Charges from multiple gyms in two consecutive months';
  return btn('dealNotice',`<i class="offerIcon toneBills">${ic('Bills',19)}</i><span class="grow"><b>${esc(n.name)}${n.kind==='bill'?' · Check this bill':''}</b><small>${esc(value)}</small></span>${ic('right',15)}`,'','plain billNotice',i);
 }
 function showNotice(n,m){
  if(!n)return;
  const summary=n.kind==='bill'?`In ${mName(m.end)}, recorded charges were <strong>${fmt(n.value)}</strong> after credits. The prior two months averaged <strong>${fmt(n.typical)}</strong>. Check for one-time charges, extra services or a discount that ended before treating this as recurring.`:
   `More than one gym appears in each of the last two calendar months. Check whether these charges cover different people, one-time fees or memberships you still use.`;
  modal(n.name,`<p>${summary}</p><p>${mName(m.start,true)} – ${mName(m.end,true)} · ${n.rows.length} entries</p>${table(n.rows)}${link('Check recurring costs','Planning')}`,null,true);
 }
 function open(d,m){
  if(!d)return;
  const costText=d.why==='merchant'?'at related merchants':'in '+d.category;
  const context=d.rows.length?`<p>${fmt(d.spend)} net ${esc(costText)} · ${d.count} purchases before credits · ${mName(m.start,true)} – ${mName(m.end,true)}. These are past charges. Eligibility needs to be checked separately.</p>
    <details class="offerProof"><summary>See ${d.rows.length} matching entries</summary>${table(d.rows)}</details>`:
   d.why==='card'?`<p>Fiorino matched a card label in your plan. Check the current card, eligibility and prior redemptions. ${link('Review cards','Rewards')}</p>`:'';
  modal(d.brand,`<div class="row offerTitle">${glyph(d)}<h3 class="grow">${esc(d.title)}</h3>${pin(d)}</div>
    ${d.code?`<div class="promoCode"><span>Checkout code</span><b>${esc(d.code)}</b></div>`:''}
    <p>${esc(d.note)}</p>
    <div class="offerDates"><span>${esc(badgeFor(d))}</span><span>${d.expires?'Listed until '+dateLabel(d.expires):'Reviewed '+dateLabel(Deals.reviewed)}</span></div>
    <div class="offerActions">${outbound(d.url,d.action)}${d.code?outbound('https://www.pcoptimum.ca/presidents-choice-pcoptimum','Points terms'):''}</div>
    ${context}
    <div class="actions">${btn('dealCalc','Check the math','Budgets','',d.id)}${btn('dealLog','Log savings','plus','primary',d.id)}</div>`,null,true);
 }
 function calculator(d){
  const amount=(k,l,v='')=>`<label>${l}<input id="deal-${k}" type="number" step=".01" inputmode="decimal" min="0" max="10000000" placeholder="0.00" value="${v}"></label>`;
  modal('Is it a good deal?',`<p>${d?esc(d.brand)+' · ':''}Compare with what you already planned to spend. Only count dollar discounts or confirmed credits. Leave points out.</p>
   <div class="fields dealFields">
   ${amount('original','Planned spend ($)')}${amount('minimum','Minimum spend ($)',d?.math?.minimum??'')}
   <label>Discount type${select('deal-type',[['dollar','Dollars off'],['percent','Percent off']],'dollar','Discount type')}</label>
   ${amount('discount','Discount amount',d?.math?.discount??'')}${amount('cap','Maximum discount ($)')}${amount('fees','Extra fees or markup ($)')}</div>
   <output id="dealResult" aria-live="polite"></output><small>Assumes you reach the minimum and the whole basket qualifies. Leave optional amounts blank if they do not apply.</small>`);
  const el=id=>dialog.querySelector('#deal-'+id);
  const update=()=>{
   let html;
   try{
    const data=Object.fromEntries(['original','minimum','discount','cap','fees'].map(k=>[k,el(k).validity?.badInput?NaN:Number(el(k).value||0)]));
    if(!el('original').value||!el('discount').value)html='Enter your planned spend and the discount.';
    else {
     const r=Deals.preview({...data,type:el('type').value});
     const result=r.benefit>0?'Save '+fmt(r.benefit):r.benefit<0?'Pay '+fmt(-r.benefit)+' more':'Break even';
     html=`<strong class="${r.benefit<0?'ciWarn':r.benefit>0?'ciLess':''}">${result}</strong><span>${fmt(r.cost)} effective cost · ${fmt(r.reduction)} off</span>
       ${r.extra?`<span>Reaching this minimum adds ${fmt(r.extra)} in purchases.</span>`:''}`;
    }
   }catch{html='Check your amounts and use a percentage from 0.01 to 100.'}
   dialog.querySelector('#dealResult').innerHTML=html;
  };
  for(const k of ['original','minimum','discount','cap','fees','type'])el(k).oninput=el(k).onchange=update;
  update();el('original').focus?.()
 }
 function log(d){
  modal('Log savings',`<p>Enter the amount you actually saved after fees. Don’t log unredeemed points or an estimate. This personal tally never changes your transactions or budget.</p>
   ${field('name','Merchant or offer',d?.brand||'','text','maxlength="80" required')}
   ${field('amount','Net savings (CAD)','','number','min="0.01" required')}
   ${field('date','Date',today,'date','required max="'+today+'"')}
   ${submit('Log savings')}`,v=>{
    const n=Number(v.amount);
    if(!v.name.trim()||n<=0||Math.round(n*100)/100!==n||v.date>today)throw Error('Enter a name, a positive dollar amount and a date up to today.');
    const history=[{id:uid(),name:v.name.trim(),date:v.date,cents:Math.round(n*100)},...state.deals.history];
    state.deals=Deals.validate({...state.deals,history});save('Savings logged')
   })
 }
 function journal(){
  const rows=[...state.deals.history].sort((a,b)=>b.date.localeCompare(a.date));
  modal('Savings log',`<div class="dealJournal"><strong>${fmt(saved())} in ${mName(current)}</strong><p>Only savings you log are included. This tally is separate from your budget and balances.</p>
    ${rows.map(r=>`<div class="row"><span class="grow"><b>${esc(r.name)}</b><small>${dateLabel(r.date)}</small></span><strong>${fmt(r.cents/100)}</strong>${btn('dealUndo','Undo','','link',r.id)}</div>`).join('')||empty('No savings logged yet.')}
    <div class="actions">${btn('dealLog','Log savings','plus','primary')}</div></div>`);
 }
 function visible(d){
  const text=[d.brand,d.title,d.label,d.note,d.code,d.group,...(d.rows||[]).map(t=>t.description)].join(' ').toLowerCase();
  return text.includes(search.trim().toLowerCase())&&(!filter||filter===d.group);
 }
 function localResults(){
  if(!feed)return `<div class="dealEmpty"><p>${failed?'Fiorino couldn’t retrieve PRESTO listings. Check the official offers page or try again.':'Checking the latest public listings…'}</p>${outbound(perkURL,'Open PRESTO Perks')}</div>`;
  const listings=feed.offers.filter(o=>(o.merchant+' '+o.offer+' '+o.mode).toLowerCase().includes(search.trim().toLowerCase()));
  const when=new Date(feed.asOf).toLocaleString('en-CA',{timeZone:'America/Toronto',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
  return `<div class="offerFeed"><p>${failed?'Refresh unavailable. Showing earlier results. ':''}PRESTO’s featured offers · ${esc(when)} Toronto time. Check the venue, dates and redemption rules on the official page. A physical or digital PRESTO card may be required.</p>
   <div class="offerGrid">${listings.map(o=>`<article class="offerCard localPerk"><span class="offerBrand"><span>${esc(o.merchant)}</span></span><strong>${esc(o.offer)}</strong><small>${esc(o.mode)}</small>
    ${outbound(perkURL,'Find on PRESTO')}</article>`).join('')}</div>${listings.length?'':empty('No featured offers matched. Try another search or browse all PRESTO offers.')}${outbound(perkURL,'All PRESTO offers')}</div>`;
 }
 function results(m){
  if(tab==='local')return localResults();
  const matched=m.programs.filter(d=>d.why);
  const base=tab==='best'&&matched.length?matched:tab==='pinned'?m.programs.filter(d=>state.deals.pins.includes(d.id)):m.programs;
  const list=base.filter(visible);
  const intro=tab==='pinned'?'Saved programs and unexpired promotions.':tab==='all'?'Public promotions, card benefits and ways to check current prices.':
   matched.length?`Based on ${m.observed} of 3 prior months with expenses (${mName(m.start,true)} – ${mName(m.end,true)}) and recent card labels. Check eligibility.`:'No spending matches yet. Browse Canadian offers to get started.';
  return `<div class="dealExplanation">${esc(intro)} ${list.length} shown.</div>
    <div class="offerGrid">${list.map(d=>card(d)).join('')}</div>
    ${!list.length?`<div class="dealEmpty"><p>${tab==='pinned'&&!base.length?'Use the bookmark on an offer to save it here.':'No matches with these filters.'}</p>${linkButton('dealTab','Browse all deals','all')}</div>`:''}
    ${tab==='best'&&!search&&!filter&&m.notices.length?`<div class="dealReview"><h2>Bills worth checking</h2>${m.notices.map(notice).join('')}</div>`:''}`;
 }
 function view(){
  const m=review();
  return `<div class="dealTop"><div><small>Logged this month</small><strong>${fmt(saved())}</strong>${linkButton('dealJournal','Savings log')}</div><div class="dealIntent"><b>Only buying what you planned?</b><p>See if a discount is still worth it after fees and minimums.</p>${btn('dealCalc','Check the math','Budgets')}</div></div>
  <div class="dealTabs" role="group" aria-label="Offer lists">${Object.entries(tabs).map(([k,n])=>`<button type="button" data-act="dealTab" data-val="${k}" aria-pressed="${tab===k}">${n}${k==='pinned'?' ('+m.programs.filter(d=>state.deals.pins.includes(d.id)).length+')':''}</button>`).join('')}</div>
  <div class="dealTools"><label>${ic('search')}<input type="search" maxlength="80" id="offerQuery" value="${esc(search)}" placeholder="Search ${tab==='local'?'PRESTO Perks':'deals, stores and codes'}" aria-label="Search offers"></label>
  ${tab==='local'?btn('dealRefresh',fetching?'Checking…':'Refresh','refresh'):select('offerFilter',[['','All categories'],...Object.keys(groups)],filter,'Offer category')}</div>
  <div id="dealResults" aria-live="polite">${results(m)}</div>
  <p class="dealFoot">${ic('lock',15)} Matching runs on this device. PRESTO listings refresh from a public page. Other offers were reviewed ${dateLabel(Deals.reviewed)}. Store and card links open separately. Prices and eligibility can change.</p>`;
 }
 async function refresh(force=false){
  if(fetching||!force&&feed&&Date.now()-Date.parse(feed.asOf)<3600000)return;
  fetching=true;failed=false;
  try{
   const r=await fetch('/api/perks',{headers:{Accept:'application/json'},referrerPolicy:'no-referrer',signal:AbortSignal.timeout(12000)});
   if(!r.ok)throw Error();
   const d=await r.json();
   if(!Array.isArray(d.offers)||!d.offers.length||!Number.isFinite(Date.parse(d.asOf)))throw Error();
   feed=d;
  }catch{failed=true}
  finally{
   fetching=false;
   if(!demo&&page==='Deals'&&tab==='local'){
    $('#dealResults').innerHTML=localResults();
    const refreshButton=main.querySelector('[data-act="dealRefresh"]');
    if(refreshButton)refreshButton.innerHTML=ic('refresh')+'Refresh';
   }
  }
 }
 function attach(){
  const q=$('#offerQuery'),f=$('#offerFilter'),m=review();
  q.oninput=()=>{search=q.value;$('#dealResults').innerHTML=results(m)};
  if(f)f.onchange=()=>{filter=f.value;$('#dealResults').innerHTML=results(m)};
  if(tab==='local')refresh()
 }
 function act(a,v){
  if(a==='dealTab'&&Object.hasOwn(tabs,v)){reset();tab=v;render();main.querySelector('.dealTabs [aria-pressed=true]')?.focus?.({preventScroll:true});return}
  if(a==='dealRefresh'){if(!fetching){const el=main.querySelector('[data-act="dealRefresh"]');if(el)el.textContent='Checking…';refresh(true)}return}
  const m=review(),d=m.programs.find(r=>r.id===v);
  if(a==='dealOpen')open(d,m);
  if(a==='dealNotice')showNotice(m.notices[Number(v)],m);
  if(a==='dealPin'&&d){
   const p=state.deals.pins,was=p.includes(v),reopen=dialog.open;
   if(!was&&p.length>=200){toast('Remove another bookmark first.');return}
   state.deals.pins=was?p.filter(k=>k!==v):[v,...p];save(was?'Bookmark removed':'Deal saved');
   if(reopen)open(d,m)
  }
  if(a==='dealCalc')calculator(d);
  if(a==='dealLog')log(d);
  if(a==='dealJournal')journal();
  if(a==='dealUndo'){
   const entry=state.deals.history.find(x=>x.id===v);
   if(entry)modal('Undo logged savings?',`<p>Remove ${fmt(entry.cents/100)} from your savings log for ${esc(entry.name)}?</p>${submit('Undo entry',btn('dealJournal','Keep entry'))}`,()=>{
    state.deals.history=state.deals.history.filter(x=>x.id!==v);save('Entry removed')
   })
  }
 }
 globalThis.DealView={view,attach,act,teaser,reset};
})();
