// Public Canadian programs. All merchant, account and amount matching stays in the browser.
(() => {
 'use strict';
 const reviewed='2026-12-16';
 const blocks={focus:'Debt plan and habits',offers:'Deals for you',progress:'Progress and goals',rewards:'Card rewards',recent:'Recent transactions',cash:'Monthly cash flow',planning:'Planning shortcuts',changes:'Spending changes',checks:'Other spending checks'};
 const blank=()=>({pins:[],hidden:[],first:'focus',focus:true,history:[]});
 const validId=id=>typeof id==='string'&&/^[a-z0-9-]{1,64}$/.test(id);
 function validate(v){
  if(v===undefined)return blank();
  const ok=(a,n,check)=>Array.isArray(a)&&a.length<=n&&a.every(check);
  const block=k=>typeof k==='string'&&Object.hasOwn(blocks,k);
  const event=r=>r&&validId(r.id)&&typeof r.name==='string'&&r.name.trim().length>0&&r.name.length<=80&&
   /^\d{4}-\d{2}-\d{2}$/.test(r.date)&&Number.isFinite(Date.parse(r.date))&&new Date(r.date).toISOString().slice(0,10)===r.date&&
   Number.isInteger(r.cents)&&r.cents>0&&r.cents<=100000000;
  if(!v||!ok(v.pins,200,validId)||!ok(v.hidden,20,block)||!block(v.first)||!ok(v.history,1500,event))
   throw Error('Check your saved deals and dashboard settings.');
  if(new Set(v.history.map(r=>r.id)).size!==v.history.length)throw Error('Each savings entry must be unique.');
  return {pins:[...new Set(v.pins)],hidden:[...new Set(v.hidden)],
   // Plans saved before this section existed had deals first by default.
   first:v.focus!==true&&v.first==='offers'?'focus':v.first,focus:true,
   history:v.history.map(({id,name,date,cents})=>({id,name,date,cents}))};
 }
 const grouped=[
  {id:'nofrills-holiday',brand:'No Frills',title:'5,000 points on $20 of select foods online',group:'Groceries',label:'5,000 pts',code:'AD5K',expires:'2026-12-31',from:'2026-12-16',
   match:/^(?:no frills|nofrills|pc express)\b/,category:'Groceries',priority:95,
   note:'Use AD5K online on $20 or more of selected frozen appetizers, deli or prepared meals. Check your store’s dates and fees before ordering. PC Optimum points are a future reward.',
   url:'https://www.nofrills.ca/en/collection/online-offers',action:'See eligible items'},
  {id:'cobalt-groceries',brand:'Amex Cobalt',group:'Cards',title:'$5 back on Instacart',label:'$5 credit',cards:['amex'],from:reviewed,expires:'2027-12-31',priority:80,
   note:'Eligible primary cardholders must register first. One $5 credit per month on a qualifying Canadian Instacart order of $10 or more from one retailer. Compare fees and markups first.',
   url:'https://www.americanexpress.com/en-ca/benefits/member-extras/cobalt-card/',action:'Check eligibility',math:{discount:5,minimum:10}},
  {id:'travel-credit',brand:'TD First Class Travel',group:'Travel',title:'Check your $100 travel credit',label:'$100 credit',cards:['fc'],priority:82,
   note:'Check that your Visa Infinite is still active and the annual credit is unused. The first eligible $500+ Expedia For TD lodging or lodging and transport package posted in a calendar year can qualify. Flights alone do not. Compare the same booking direct.',
   url:'https://www.td.com/ca/en/personal-banking/products/credit-cards/travel-rewards/first-class-travel-visa-infinite-card',action:'Review terms',math:{discount:100,minimum:500}},
  {id:'nofrills',brand:'No Frills',group:'Groceries',title:'Match a lower local price',label:'Price match',match:/^(?:no frills|nofrills)\b/,category:'Groceries',priority:53,
   note:'Show a current flyer from an approved local competitor in store. Match the item and size. Quantity limits may apply. Online-only and loyalty prices are excluded.',
   url:'https://www.nofrills.ca/en/collection/price-match',action:'See price rules'},
  {id:'weekly',brand:'Flipp',group:'Groceries',title:'Compare this week’s flyers',label:'Local flyers',category:'Groceries',priority:19,
   note:'Search for what’s already on your list. Select your area on Flipp and compare the same package size across local flyers.',
   url:'https://flipp.com/en-ca',action:'Browse flyers'},
  {id:'longos',brand:'Longo’s',group:'Groceries',title:'Check Thank You Rewards',label:'Weekly offers',match:/^longo ?s\b/,category:'Groceries',priority:49,
   note:'Check available offers and show your rewards card at checkout on a qualifying shop.',url:'https://www.longos.com/user/my-offers/',action:'See my offers'},
  {id:'pcoptimum',brand:'PC Optimum',group:'Groceries',title:'Load offers before checkout',label:'Member prices',match:/^(?:no frills|nofrills|loblaws|shoppers drug mart|pc express|real canadian superstore)\b/,priority:48,
   note:'Check the PC Optimum app and load useful offers before shopping. 10,000 points can be redeemed for $10 on eligible purchases.',url:'https://www.pcoptimum.ca/presidents-choice-pcoptimum',action:'Open PC Optimum'},
  {id:'uber-eats',brand:'Uber Eats',group:'Dining',title:'Compare pickup and delivery',label:'Promo codes',match:/^uber ?eats\b/,category:'Dining',priority:60,
   note:'Check your Promotions tab for an eligible order, then compare the delivered total with pickup. Include delivery, service fees and the menu price difference.',
   url:'https://www.ubereats.com/ca/promo',action:'Check promotions'},
  {id:'aeroplan-uber',brand:'Uber × Aeroplan',group:'Dining',title:'Earn points on a planned order',label:'1 pt / $1',match:/^uber( eats)?\b/,cards:['ap','vip'],priority:50,
   note:'Link Aeroplan in Uber. Eligible Uber Eats restaurant, grocery and retail orders of $40 or more earn one point per eligible dollar. Avoid adding items just to qualify.',
   url:'https://www.td.com/ca/en/personal-banking/products/credit-cards/td-aeroplan-benefits/uber',action:'See how to link'},
  {id:'ttc',brand:'TTC',group:'Travel',title:'Keep taps on one card or device',label:'Fare cap',match:/^(?:ttc|presto|toronto transit)\b/,category:'Transport',priority:50,
   note:'Tap the same eligible payment method every ride. After 47 paid TTC trips in a calendar month, further eligible trips that month are free. A statement charge can cover multiple taps.',
   url:'https://www.ttc.ca/riding-the-ttc/Updates/TTC-monthly-fare-capping',action:'Check fare rules'},
  {id:'go',brand:'GO Transit',group:'Travel',title:'$10 weekend day pass',label:'$10 pass',match:/^go transit\b/,category:'Transport',priority:65,
   note:'Compare a day of eligible GO bus and train travel against $10 on a Saturday, Sunday or statutory holiday. Buy online for a smartphone. Non-refundable. No UP Express or Niagara WEGO.',
   url:'https://www.gotransit.com/en/partners-and-promotions/weekend-passes-with-go',action:'Check pass terms'},
  {id:'amazon',brand:'Amazon Canada',group:'Shopping',title:'Check the price before ordering',label:'Today’s deals',match:/^(?:amazon|amzn)\b(?! (?:ca |com )?(?:prime|membership|music|video|channels|web services)\b)/,category:'Shopping',priority:55,
   note:'Compare the delivered total with the price you planned to pay. A discount on a larger bundle can still raise your total.',
   url:'https://www.amazon.ca/deals',action:'Check today’s deals'},
  {id:'triangle',brand:'Triangle Rewards',group:'Shopping',title:'Activate a weekly offer',label:'Member offer',match:/^(?:sport ?chek|canadian tire|mark s|marks)\b/,priority:43,
   note:'Check the participating retailer and expiry. Activate a relevant offer before shopping and use your Triangle membership.',
   url:'https://triangle.canadiantire.ca/en/maximize-rewards.html',action:'See offers'},
  {id:'cineplex',brand:'Cineplex',group:'Entertainment',title:'Compare Tuesday ticket prices',label:'Tuesday deal',match:/^cineplex\b/,category:'Entertainment',priority:37,
   note:'Eligible Tuesday screenings have lower pricing. Scene+ members can get another 10% off the Tuesday ticket. Check the final cost including any online booking fee.',
   url:'https://www.cineplex.com/promos/tuesday-pricing',action:'See terms'},
  {id:'amex',brand:'American Express',group:'Cards',title:'Check merchant credits',label:'Card offers',cards:['amex'],priority:63,
   note:'Open Amex Offers and register the eligible card before paying. Check the spending threshold, expiry and participating location in your account.',
   url:'https://www.americanexpress.com/ca/en/benefits/amex-offers/',action:'Open Amex Offers'},
  {id:'td',brand:'TD',group:'Cards',title:'Check personalized offers',label:'Card offers',cards:['td','cb','ci','ap','vip','fc'],priority:62,
   note:'Open My TD Rewards and select Personalized Offers. Activate any eligible offer and check the linked card and expiry before making a purchase.',
   url:'https://www.td.com/ca/en/personal-banking/products/td-offers',action:'Open TD offers'},
  {id:'presto',brand:'PRESTO Perks',group:'Entertainment',title:'Browse local discounts',label:'Toronto & area',match:/^(?:presto|go transit|ttc)\b/,priority:46,
   note:'Select your region and check the redemption steps for a physical or digital PRESTO card. Check restrictions before making plans.',
   url:'https://www.prestocard.ca/en/perks-offers/perks',action:'Browse all perks'}
 ];
 const norm=v=>String(v||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
 const cents=n=>Math.round(n*100);
 const total=rows=>rows.reduce((n,t)=>n+cents(t.amount),0)/100;
 const purchases=rows=>rows.filter(t=>t.amount>0).length;
 function review(s,date) {
  const last=date.slice(0,7), start=Forecast.monthAdd(last,-3), end=Forecast.monthAdd(last,-1);
  const overrides=new Map((s.rewards?.accounts||[]).map(x=>[x.name,x.id]));
  const cards=new Set(), rows=[];
  for(const t of s.transactions){
   if(t.date<start||t.date>date)continue;
   cards.add(overrides.get(t.account)??Rewards.infer(t.account));
   if(t.date.slice(0,7)===last||['Income','Investments','Transfers'].includes(t.category)||!t.amount)continue;
   rows.push(t);
  }
  const labels=new Map(rows.map(t=>[t,norm(t.description)]));
  const hits=re=>rows.filter(t=>! /^(?:pc express pass|uber (?:direct pass|pass|one))\b/.test(labels.get(t))&&re.test(labels.get(t)));
  const programs=grouped.filter(d=>(!d.from||d.from<=date)&&(!d.expires||date<=d.expires)).map(item=>{
   const direct=item.match?hits(item.match):[];
   const matched=item.cards?.some(c=>cards.has(c));
   const related=item.category?rows.filter(t=>t.category===item.category):[];
   const hasMerchant=purchases(direct)>0 && total(direct)>0;
   const why=hasMerchant?'merchant':matched?'card':purchases(related)&&total(related)>0?'category':'';
   const samples=why==='merchant'?direct:why==='category'?related:[];
   const score=(why==='merchant'?110:why==='card'?106:why==='category'?35:0)+item.priority+Math.min(15,purchases(samples));
   return {...item,why,rows:samples,spend:total(samples),count:purchases(samples),score};
  }).sort((a,b)=>b.score-a.score||a.brand.localeCompare(b.brand));
  const notices=[];
  const bills=new Map();
  for(const row of rows){
   if(row.category!=='Bills')continue;
   const name=Drivers.merchant(row.description);
   if(!bills.has(name))bills.set(name,[]);
   bills.get(name).push(row);
  }
  for(const [name,items] of bills){
   const [a,b,z]=[start,Forecast.monthAdd(start,1),end].map(m=>total(items.filter(r=>r.date.startsWith(m))));
   const typical=Math.round((cents(a)+cents(b))/2)/100;
   if(a>0&&b>0&&Math.abs(a-b)<=typical*.15&&z>=typical*1.25&&cents(z)-cents(typical)>=1000){
    notices.push({name,kind:'bill',delta:(cents(z)-cents(typical))/100,typical,value:z,rows:items});
   }
  }
  notices.sort((a,b)=>b.delta-a.delta);
  const gyms=new Map();
  for(const r of hits(/^(?:ymca|fit ?4 ?less|goodlife|good life fitness|planet fitness|equinox)\b/)){
   const name=labels.get(r).replace(/^fit ?4 ?less\b.*/,'fit4less').split(' ')[0];
   if(!gyms.has(name))gyms.set(name,[]);
   gyms.get(name).push(r);
  }
  const recent=[...gyms.values()].filter(list=>[end,Forecast.monthAdd(end,-1)].every(m=>total(list.filter(r=>r.date.startsWith(m)))>0));
  if(recent.length>=2)notices.push({kind:'gym',name:'Multiple gym charges',rows:recent.flat(),value:total(recent.flat())});
  return {programs,notices,start,end,observed:new Set(rows.map(t=>t.date.slice(0,7))).size};
 }
 function preview({original,minimum=0,discount,type='dollar',cap=0,fees=0}){
  if (![original,minimum,discount,cap,fees].every(x=>Number.isFinite(x)&&x>=0&&x<=10000000&&cents(x)/100===x)||
    !['dollar','percent'].includes(type)||!original||!discount||type==='percent'&&discount>100)throw Error('Use valid positive prices and discounts, with at most two decimal places.');
  const basket=Math.max(cents(original),cents(minimum));
  const reduction=Math.min(basket,cap?cents(cap):basket,type==='percent'?Math.round(basket*cents(discount)/10000):cents(discount));
  const cost=basket-reduction+cents(fees);
  return {extra:(basket-cents(original))/100,reduction:reduction/100,cost:cost/100,benefit:(cents(original)-cost)/100};
 }
 globalThis.Deals={blank,validate,blocks,review,preview,reviewed};
})();
