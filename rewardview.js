// The rewards screen only sees the unlocked plan.
(() => {
 'use strict';
 const {cards}=Rates;
 let span=3,tab='moves';
 const format=v=>money(v,true);
 const diff=v=>(v>0?'+':'')+format(v);
 const amount=(unit,v)=>unit==='CAD'?format(v)+' cash':Math.round(v).toLocaleString('en-CA')+' '+unit+' pts';
 const earned=q=>amount(q.unit,q.earned);
 const showRate=q=>q.rate+(q.unit==='CAD'?'% back':'× '+q.unit)+(q.capped?' · cap reached':'');
 const model=()=>Rewards.estimate(state,today,span);
 const label=x=>mName(x.start,true)+' – '+mName(add(x.end,-1),true);
 const plural=(n,s)=>n+' '+(n===1?s:s==='entry'?'entries':s+'s');
 const selectButton=(a,v,title,on)=>`<button type="button" data-act="${a}" data-val="${esc(v)}" aria-pressed="${on}">${esc(title)}</button>`;
 const tags={amex:'Amex',fc:'TD',td:'TD',ap:'AP',vip:'AP',cb:'CB',ci:'CB',debit:'DB',promo:'%'};
 const logo=id=>`<i class="rvCard rv-${id}" aria-hidden="true">${tags[id]}</i>`;
 const metric=(label,val,cls='')=>`<div class="rvStat ${cls}"><small>${label}</small><b>${val}</b></div>`;
 const row=(action,index,icon,heading,sub,value,under='')=>btn(action,`${icon}<span class="rvName"><b>${heading}</b><small>${sub}</small></span><span class="rvRight"><b>${value}</b>${under?`<small>${under}</small>`:''}</span>${ic('right',15)}`,'','plain rvRow',index);
 function teaser(){
  const m=model();
  if(!m.cards.some(c=>c.id!=='debit'))return '';
  return `<section class="rvTeaser"><div class="inline">${logo('vip')}<div><h2>Card rewards</h2><small>${hidden?'Compare your cards':m.moves.length?m.moves.length+(m.moves.length===1?' potential switch':' potential switches')+' · '+diff(m.gain)+' in estimated annual value':'See which card earns more on your usual purchases'}</small></div></div>${link('Compare cards','Rewards')}</section>`
 }
 function view(){
  const m=model(),bills=m.items.filter(i=>i.billing),interest=m.cards.filter(b=>b.interest>0),list=tab==='moves'?m.moves:tab==='bills'?bills:tab==='check'?m.items.filter(i=>i.reason):m.items;
  const changes=Object.entries(m.net).filter(([u,n])=>Math.abs(n)>=(u==='CAD' ? .005 : .5));
  const switchCosts=m.moves.reduce((sum,i)=>sum+i.best.cost,0);
  const base=m.prefs.promo?Rewards.estimate({...state,rewards:{...m.prefs,promo:0}},today,span):m;
  const example=m.prefs.promo?m:Rewards.estimate({...state,rewards:{...m.prefs,promo:5,cap:0}},today,span);
  const extra=example.gain-base.gain,offerCount=example.moves.filter(i=>i.best.id==='promo').length;
  return `<div class="rvTop row"><div><b>${label(m)}</b><small>Past calendar months · Coverage may be partial</small></div><div class="rvTabs">${[3,6,12].map(n=>selectButton('rewardsSpan',n,n===12?'1Y':n+'M',span===n)).join('')}</div></div>
   <section class="rvHero">
    <div class="rvStats">${metric('Estimated added value / year',diff(m.gain),'rvLead')}${metric('Current cards / year',format(m.before))}${metric('After switches / year',format(m.after))}</div>
    <div class="rvUnits">${changes.map(([u,v])=>`<span class="${v>0?'rvUp':''}">${v>0?'+':''}${amount(u,v)}</span>`).join('')||'<span>No estimated change to rewards</span>'}</div>
    <p>${m.active.length} merchants projected over 12 months. Points earned and given up are shown separately. ${switchCosts?format(switchCosts)+' in switching costs deducted.':''} This estimate assumes the selected cards and merchant codes qualify. ${m.prefs.promo?'Your hypothetical offer is included.':''}</p>
    ${m.displaced?'<p>A shared spending cap changes other rewards. No switch gains are counted until the assumptions are adjusted.</p>':''}
   </section>
   ${m.accounts.some(a=>a.inferred&&a.id!=='skip')?`<div class="rvVerify">${ic('info',18)}<span>Card tiers are estimated from account names. Confirm the exact versions to refine the calculation.</span>${btn('rewardsEdit','Confirm cards','','link')}</div>`:''}
   <div class="rvGrid"><section class="rvCharges">
    <div class="row"><h2>Where to use each card</h2></div>
    <div class="rvTabs rvFilters">${[['moves','Switches'],['bills','Subscriptions & bills'],['check','Check'],['all','All merchants']].map(([v,n])=>selectButton('rewardsTab',v,n,tab===v)).join('')}</div>
    <p>${tab==='check'?'Excluded from the forecast. Open a merchant to check its charges and assumptions.':tab==='bills'?'Recurring candidates only. Confirm how each merchant codes the charge. Generic app-store payments are under Check.':'Open a merchant for the latest card, charge history and points comparison.'}</p>
    <div class="rvList">${list.map(i=>row('rewardsItem',m.items.indexOf(i),logo(i.from),esc(i.name),
     i.reason?esc(i.reason):cards[i.from].short+(i.best.id!==i.from?' → '+cards[i.best.id].short:' · Keep'),
     i.reason?format(i.spend):i.delta>0?diff(i.delta):'Keep',i.reason?'recorded':'per year')).join('')||empty(tab==='moves'?'No projected switches for this period. Review the cards and unchecked merchants.':'No matching purchases in this period.')}</div>
    </section>
    <div class="rvRail">
    ${m.interest>0?`<section class="rvInterest"><h2>Card interest charged</h2><strong>${format(m.interest)}</strong><small>Credit cards · ${label(m)}</small>
    <p>${m.interest>m.gain?'These charges exceed the projected gain from a full year of card switches. ':''}Check the interest entries before moving bills to a card carrying a balance.</p>
    ${interest.map(b=>row('rewardsCost',m.cards.indexOf(b),'',cards[b.id].short,'Interest',format(b.interest))).join('')}</section>`:''}
    <section><h2>Spending by account</h2><p>Net purchases · ${label(m)}. Open an account to see its merchants, fees and credits.</p>
    ${m.cards.map((b,k)=>row('rewardsCard',k,logo(b.id),esc(b.account),cards[b.id].short,format(b.net),plural(b.rows.length,'entry'))).join('')||empty('Choose which accounts to include under Cards & rates.')}
    <small>${m.ignored.length} entries in excluded accounts. Transfers, housing, investment contributions, card fees and interest earn no rewards in this estimate.</small></section>
    <section class="rvSim"><h2>What if bills earned ${m.prefs.promo||5}%?</h2>
    <div class="rvStat rvUp"><b>${diff(extra)}</b><small>Beyond the best existing cards · per year</small></div>
    <p>${offerCount} recurring merchants would benefit. ${m.prefs.promo?'This hypothetical offer is included in the headline.':'This example assumes an uncapped offer for one year. It is excluded from the headline.'} Confirm the rate, duration and cap with the issuer.</p>
    ${btn('rewardsEdit',m.prefs.promo?'Edit '+m.prefs.promo+'% offer':'Model an offer','edit')}</section>
    </div></div>
    <p class="rvCaption">Fiorino never changes a payment method. Check the card issuer’s posted rewards and merchant acceptance before switching. ${btn('rewardsHow','See assumptions & sources','','link')}</p>`
 }
 function edit(m){
  const choices=[['skip','Exclude account'],...Object.entries(cards).filter(([id])=>id!=='promo').map(([id,c])=>[id,c.name])];
  const p=m.prefs;
  const numeric=(key,label,max=10)=>num(key,label,p[key],`required min="0" max="${max}"`);
  modal('Cards & rates',`<p>Match each account to the card you use today. These choices only affect this comparison.</p>
   <div class="fields">${m.accounts.map((a,i)=>`<label>${esc(a.name)}${select('card'+i,choices,a.id,'Product for '+a.name)}</label>`).join('')}</div>
   <h3>Value per point in Canadian cents</h3>
   <div class="fields">${numeric('mr','Amex Membership Rewards')}${numeric('td','TD Rewards')}${numeric('ap','Aeroplan')}</div>
   <p>1¢ per Amex point reflects an eligible statement credit. 0.5¢ per TD point assumes Expedia For TD. The default 1¢ per Aeroplan point is an editable scenario. Different redemptions can change the ranking.</p>
   <h3>Hypothetical cash back on recurring bills</h3>
   <div class="fields">${numeric('promo','Cash back % · 0 disables',100)}${numeric('cap','Annual spend cap · 0 for no cap',10000000)}</div>
   <p>Enter 5 to simulate 5% for one year. Only eligible recurring bills and direct streaming are modelled. The offer pays zero above its cap.</p>
   ${submit('Update comparison',btn('close','Cancel'))}`,v=>{
    state.rewards=Rewards.validate({...p,...Object.fromEntries(['mr','ap','td','promo','cap'].map(k=>[k,+v[k]])),accounts:m.accounts.map((a,i)=>({name:a.name,id:v['card'+i]}))});
    save('Card comparison updated')
   },true)
 }
 function item(m,i){
  const t=i.last;
  const compared=i.reason?empty('Outside the forecast · '+i.reason):`<div class="rvStats rvPair">${metric('Monthly estimate',format(i.monthly))}${metric('Added value / year',diff(i.delta),'rvUp')}</div>
   <h3>Projected rewards over 12 months</h3>
   ${i.options.map(o=>`<div class="rvRow">${logo(o.id)}<span class="rvName"><b>${cards[o.id].name}</b><small>${showRate(o)}${o.id===i.from?' · Current':''}${o.id===i.best.id?' · Best estimate':''}</small></span>
   <span class="rvRight"><b>${earned(o)}</b><small>${format(o.net)} value${o.cost?' after costs':''}</small></span></div>`).join('')}
   <p>${i.discount} ${i.canadian?'':'Amex domestic bonuses for dining, groceries, gas and rides are omitted because the location is uncertain.'} ${i.noAmex?'Amex acceptance is restricted in this scenario.':''}</p>`;
  modal(i.name,`<div class="rvSource">${logo(i.from)}<div><b>${esc(t.account)} · ${format(t.amount)}</b><small>Latest charge · ${dateLabel(t.date)} · ${esc(t.sourceLabel||t.description)}</small></div></div>
   <p>${format(i.spend)} net · ${label(m)} · ${plural(i.months,'purchase month')}. ${i.mixed?'Card usage changed. The latest payment method is the baseline.':''}</p>
   ${compared}
   <details class="rvRule"><summary>Check category, acceptance & costs</summary>
    <p>Confirm the rewards category with the issuer. Updating this setting leaves your budget categories unchanged. Confirming a debit bill assumes you can switch to a card.</p>
    <div class="fields"><label>Rewards category${select('kind',Object.entries(Rewards.kinds),i.kind,'Rewards category')}</label>${num('fee','Monthly cost or discount lost if moved',i.fee,'min="0" max="100000" required')}</div>
    <label class="check"><input type="checkbox" name="noAmex" ${i.noAmex?'checked':''}>Exclude Amex as a destination</label>
    <label class="check"><input type="checkbox" name="canadian" ${i.canadian?'checked':''}>Eligible Canadian purchase for Amex bonuses</label>
    <p>Confirming includes variable and non-monthly purchases if there are two purchase months and a recent charge. One-off and stale purchases stay excluded.</p>
    ${submit('Confirm assumptions',i.rule?btn('rewardsReset','Reset','','link',m.items.indexOf(i)):'')}
   </details>
   <h3>Charges and credits</h3><p>Includes this month to identify the latest payment method. Current-month activity is excluded from period totals.</p>${table(i.rows)}`,v=>{
    const rules=m.prefs.rules.filter(r=>r.name!==i.key);
    rules.push({name:i.key,kind:v.kind,fee:+v.fee,noAmex:!!v.noAmex,canadian:!!v.canadian});
    state.rewards=Rewards.validate({...m.prefs,rules});save('Merchant assumptions saved');
    const update=model();item(update,update.items.find(x=>x.key===i.key))
   },true)
 }
 function account(c,cost){
  const buckets=new Map();
  for(const t of c.rows){
   const n=t.description;
   if(!buckets.has(n))buckets.set(n,[]);
   buckets.get(n).push(t)
  }
  modal(c.account,cost?`<h3>Card interest · ${format(c.interest)}</h3>${table(c.interestRows)}`:`<div class="rvStats">${metric('Net purchases',format(c.net))}${metric('Net fees',format(c.fees))}${metric('Interest',format(c.interest))}</div>
   <p>Open a merchant to see the purchases and credits on this account.</p>
   ${[...buckets].sort((a,b)=>sum(b[1])-sum(a[1])).map(([name,items])=>`<details class="rvHistory"><summary>${esc(name)} · ${format(sum(items))}</summary>${table(items)}</details>`).join('')}
   ${c.feeRows.length||c.interestRows.length?`<details class="rvHistory"><summary>Fees, rebates and interest</summary>${table([...c.feeRows,...c.interestRows])}</details>`:''}`,null,true)
 }
 function how(){
  const td='https://www.td.com/ca/en/personal-banking/products/credit-cards/';
  const sources=[
   ['Amex Cobalt','https://www.americanexpress.com/ca/en/benefits/cobalt-card/'],
   ['Eligible streaming','https://www.americanexpress.com/ca/en/benefits/cobalt-card/streaming-services/'],
   ['TD Cash Back',td+'cash-back/cash-back-visa-card'],['TD Cash Back Infinite',td+'cash-back/cash-back-visa-infinite-card'],
   ['First Class Travel',td+'travel-rewards/first-class-travel-visa-infinite-card'],['TD Rewards Visa',td+'travel-rewards/rewards-visa-card'],
   ['TD redemption options',td+'td-rewards/redeem-td-rewards-points'],
   ['Aeroplan Infinite',td+'aeroplan/aeroplan-visa-infinite-card'],['Aeroplan Privilege',td+'aeroplan/aeroplan-visa-infinite-privilege-card']
  ];
  modal('How rewards are estimated',`<h3>Same purchases, different cards</h3><p>We compare 12 months of spending at the latest observed payment method with a suggested card for each merchant. Different programs are valued in CAD using your settings. Cash back stays separate. These projections do not show points already earned.</p>
   <h3>Which charges count</h3><p>Net purchases across the selected calendar months are divided by the full window, including gaps. Stable monthly bills use the median of up to three recent charges, including the current month. Merchants need activity in two previous months and a charge within 48 days for bills or 65 for other spending. We hold back uncertain amounts, debit and most travel until reviewed. We use today’s card types throughout, regardless of when a card was upgraded. Account totals include one-off purchases. Check missing dates in Transactions.</p>
   <h3>What can change the estimate</h3><p>Statement labels do not establish the network’s merchant codes or recurring flag. Amex Cobalt offers 5× on eligible Canadian food and groceries up to $2,500 per month, and 3× on select direct Canadian streaming. A subscription alone does not qualify for 5×. TD recurring rates depend on the exact product and how the charge posts.</p>
   <p>We start with fresh caps for the projected year. We allocate them first to larger estimated gains, using flat monthly spend. Unmodelled purchases could use some of that capacity. TD point estimates use rounded purchase dollars. Actual points, posting dates and rounding may vary. Annual fees, welcome offers, anniversary bonuses and foreign transaction fees are excluded. Add surcharges and lost discounts in a merchant’s settings.</p>
   <h3>Issuer terms</h3><div class="rvRefs">${sources.map(([name,url])=>`<a href="${url}" target="_blank" rel="noreferrer noopener">${name} ↗</a>`).join('')}</div>`,null,true)
 }
 function act(a,v){
  if(a==='rewardsSpan'&&[3,6,12].includes(+v)){span=+v;render();return}
  if(a==='rewardsTab'&&['moves','bills','check','all'].includes(v)){tab=v;render();return}
  if(a==='rewardsHow')return how();
  const m=model();
  if(a==='rewardsEdit')return edit(m);
  if(a==='rewardsItem'&&m.items[+v])return item(m,m.items[+v]);
  if(a==='rewardsReset'&&m.items[+v]){
   state.rewards.rules=m.prefs.rules.filter(r=>r.name!==m.items[+v].key);save('Estimate reset');return
  }
  if((a==='rewardsCard'||a==='rewardsCost')&&m.cards[+v])return account(m.cards[+v],a==='rewardsCost')
 }
 globalThis.RewardView={view,teaser,act}
})();
