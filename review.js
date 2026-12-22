'use strict';
// Group only the rows backing the selected signal. Groups can overlap.
function costGroups(rows,key){
 const map=new Map();
 for(const row of rows){
  const label=key(row);
  if(!map.has(label))map.set(label,[]);
  map.get(label).push(row);
 }
 return [...map].map(([name,rows])=>({name,rows,total:sum(rows)})).sort((a,b)=>b.total-a.total)
}
function moneyChecks(){
 const {fees,recurring,small,gym}=Insights.analyse(state.transactions,month,month===current?Number(today.slice(-2)):31);
 const checks=[];
 if(fees.rows.length){
  const groups=costGroups(fees.rows,t=>t.account);
  checks.push({key:'fees',icon:'Bills',title:'Interest & fees',...fees,groups,
   tip:groups[0].total>0?`${groups[0].name} led at ${money(groups[0].total,true)}. Check its statement for interest and fee rebates.`:'Check the fees and rebates recorded on your statements.',
   note:'Likely interest and financial fees, grouped by account. Credits reduce the total. Compare each charge with your statement, especially recurring interest.'});
 }
 if(gym.rows.length){
  const groups=costGroups(gym.rows,t=>Drivers.merchant(t.description)), gyms=groups.filter(g=>g.total>0);
  const benefit=state.events.find(e=>e.type==='benefit'&&add(e.month,11)>=current);
  checks.push({key:'gym',icon:'Health',title:'Gym charges',...gym,groups,
   tip:gyms.length>1?`${gyms.slice(0,2).map(g=>g.name).join(' and ')} both charged you. Check which memberships you still use.`:'Keep your receipts and check which gym costs your benefits cover.',
   note:'These charges match common gym names. Check whether any overlap was intentional. Listed amounts reflect recorded transactions before any planned benefit.',
   extra:benefit?btn('event',`${benefit.confirmed?'Confirmed':'Estimated'} gym benefit · ${money(benefit.amount)} from ${mName(benefit.month,true)}`,'edit','link',benefit.id):''});
 }
 if(small.rows.length){
  const groups=costGroups(small.rows,t=>t.category);
  checks.push({key:'small',icon:'Shopping',title:'Purchases under $20',...small,groups,
   tip:`${small.rows.length} ${small.rows.length===1?'purchase':'purchases'}. ${groups[0].name} accounted for ${money(groups[0].total,true)}. See where the small amounts add up.`,
   note:`These are individual purchases before refunds, excluding housing, bills and detected interest and fees. Spending 20% less on this group would have left ${money(small.total*.2,true)} more this month.`});
 }
 if(recurring.length){
  checks.push({key:'bills',icon:'calendar',title:'Possible repeat bills',total:sum(recurring,'total'),rows:recurring.flatMap(g=>g.rows),groups:recurring,
   tip:`${recurring.length} recurring pattern${recurring.length===1?'':'s'}, including ${recurring[0].name}. Check what you still use before it renews.`,
   note:'Similar monthly totals at the same merchant over two or three consecutive months, within 15%. Utilities and memberships can both appear. Review the charges before assuming a subscription.'});
 }
 return checks
}
function checkPanel(){
 const checks=moneyChecks();
 if(!checks.length)return '';
 return `<section class="section"><div class="row"><h2>Where to look first</h2><small>${mName(month,true)}</small></div>
 <p>Open a tip to see the charges. Groups can overlap and only include recorded activity.</p>
 <div class="checkGrid">${checks.map(c=>btn('checkRows',`${badge(c.icon)}<span class="grow"><span class="row"><strong>${c.title}</strong><b>${money(c.total,true)}</b></span><small>${esc(c.tip)}</small></span>${ic('right',15)}`,'','plain checkTile',c.key)).join('')}</div></section>`
}
function showCheck(key,idx){
 const c=moneyChecks().find(check=>check.key===key);
 if(!c)return;
 const group=c.groups[idx];
 const groups=group?btn('checkRows','All groups','back','link',key):c.groups.map((g,i)=>btn('checkGroup',
  `<span class="grow"><strong>${esc(g.name)}</strong><small>${g.months?g.months+' months in a row · '+money(g.typical,true)+'/mo on average':g.rows.length+(g.rows.length===1?' entry':' entries')}</small></span><b>${money(g.total,true)} ${ic('right',15)}</b>`,'','plain row entry',key+'|'+i)).join('');
 modal(group?group.name:c.title,`<div class="row"><b class="amount">${money((group||c).total,true)}</b><small>${mName(month)}</small></div>
 <p>${esc(c.note)}</p>${c.extra||''}${groups}<h3>${group?'Matching':'All'} transactions</h3>${table((group||c).rows)}`,null,true)
}
// Show the monthly limit alongside actual activity, even for a past month.
function limitTip(d){
 if(!category||account||month>current)return '';
 const frozen=Freeze.forMonth(state,month,today);
 if(frozen){
  const item=frozen.item(category);
  if(!item||hidden)return '';
  return `<div class="limitTip">${Freeze.name(item.name)} · ${money(item.spent,true)} of ${money(item.limit,true)} freeze limit ${link('View budget','Budgets')}</div>`;
 }
 if(!state.budgets[category])return '';
 const {limit:cap,carry}=Rolls.forMonth(state,month)[category];
 const left=Math.round((cap-d.current)*100)/100;
 const remainingDays=new Date(+month.slice(0,4),+month.slice(5),0).getDate()-Number(today.slice(-2))+1;
 const pace=month===current&&left>0?` · ${money(left/remainingDays,true)} per day including today`:'';
 return `<div class="limitTip"><div class="row"><span>${money(Math.abs(left),true)} ${left<0?'above':'under'} your ${money(cap,true)} limit${carry?' ('+delta(carry,true)+' rolled)':''}${pace}</span>${btn('budgets','Edit limits','edit','link')}</div>${bar(cap?d.current/cap*100:d.current>0?100:0,left<0?'#db805a':color[category])}</div>`
}
