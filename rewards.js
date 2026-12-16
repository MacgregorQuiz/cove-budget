// Local estimates only. No automatic payments, card credentials or network calls.
(() => {
 'use strict';
 const kinds={general:'Other purchase',dining:'Dining & food delivery',grocery:'Grocery store',rides:'Taxi & rideshare',transit:'Public transit',fuel:'Gas or charging',stream:'Eligible direct streaming',bill:'Recurring bill',travel:'Travel',air:'Direct Air Canada',skip:'Exclude'};
 const blank=()=>({mr:1,ap:1,td:.5,promo:0,cap:0,accounts:[],rules:[]});
 function validate(raw){
  const s=blank();
  if(raw==null)return s;
  const ok=v=>{if(!v)throw Error('Check the saved rewards settings.')};
  for(const k of ['mr','ap','td','promo','cap'])if(raw[k]!=null){
   ok(Number.isFinite(raw[k])&&raw[k]>=0&&raw[k]<=(k==='cap'?1e7:k==='promo'?100:10));s[k]=raw[k]
  }
  for(const k of ['accounts','rules']){
   ok(Array.isArray(raw[k]||[])&&(raw[k]||[]).length<=10000);
   for(const r of raw[k]||[]){
    ok(typeof r?.name==='string'&&r.name.length<=600);
    if(k==='accounts'){
     ok(r.id==='skip'||(Object.hasOwn(Rates.cards,r.id)&&r.id!=='promo'));s.accounts.push({name:r.name,id:r.id})
    }else{
     ok(Object.hasOwn(kinds,r.kind)&&Number.isFinite(r.fee)&&r.fee>=0&&r.fee<=1e5);
     s.rules.push({name:r.name,kind:r.kind,fee:r.fee,noAmex:typeof r.noAmex==='boolean'?r.noAmex:undefined,canadian:typeof r.canadian==='boolean'?r.canadian:undefined})
    }
   }
  }
  return s
 }
 function infer(account){
  const a=String(account).toLowerCase();
  if(/cobalt/.test(a))return 'amex';
  if(/aeroplan/.test(a))return /privilege/.test(a)||!/infinite/.test(a)?'vip':'ap';
  if(/cash\s*back/.test(a))return /infinite/.test(a)?'ci':'cb';
  if(/first class|travel.*rewards/.test(a))return 'fc';
  if(/td.*rewards/.test(a))return 'td';
  if(/chequing|checking|debit/.test(a))return 'debit';
  return 'skip'
 }
 const skip=new Set(['Income','Transfers','Investments','Housing']);
 const clean=s=>String(s||'').trim().replace(/\s+/g,' ');
 const cents=n=>Math.round(n*100), round=n=>cents(n)/100;
 const total=rows=>rows.reduce((a,t)=>a+cents(t.amount),0)/100;
 const period=(m,n)=>new Date(Date.UTC(+m.slice(0,4),+m.slice(5)-1+n,1)).toISOString().slice(0,7);
 const feeType=t=>{
  const n=clean(t.description);
  if(/^(?:(?:cash advance|retail|purchase|credit|debit|balance transfer|card|student line of credit) )?interest(?: charge| charged| on purchases| on cash advances)?$|^interest charges?\b/i.test(n))return 'interest';
  if(/^(?:membership fee instal+ment|annual membership fee|credit card fee|card fee|monthly account fee|monthly fee|fee rebate|annual card fee|membership fee|cash back credit)\b/i.test(n))return 'fees';
  return /^(?:annual fee|membership fee instal|card membership fee|late (?:payment )?fee|cash advance|balance transfer|overlimit fee|foreign exchange fee|payment (?:received|thank)|rewards? (?:redemption|credit)|disputed charge credit|fraud adjustment|credit card payment|finance charge|returned payment fee|cash back (?:credit|redemption)|cashback credit|overdraft fee|service charge|payment protection|atm withdrawal)\b/i.test(n)?'fees':''
 };
 const domestic=t=>/\b(?:canada|toronto|montreal|montréal|niagara|hamilton|vancouver|kingston|ottawa|calgary|mississauga|ontario|ont|edmonton|burlington|oakville|etobicoke|scarborough|st catharines|north york|halifax|quebec|victoria bc|winnipeg|ottawa on)\b/i.test(t.sourceLabel||t.description);
 const direct=/^(?:apple tv\+|apple music|crave|disney\+|fubotv|hayu|netflix|rds|siriusxm canada|spotify|tsn)(?: canada)?$/i;
 function classify(t){
  const n=clean(t.description);
  if(direct.test(n))return 'stream';
  if(/^(?:amazon prime|prime video|apple icloud|icloud|microsoft 365|google workspace|canva|chatgpt|claude|grok|notion|tradingview|github|cursor|uber (?:direct pass|one)|pc express pass|the wall street journal|rogers|bell|telus|ebox|fido|koodo|ymca|fit4less|goodlife fitness|provident energy|dreamina|adobe|openai|disney plus)$/i.test(n)||/\b(?:subscription|membership|monthly plan|internet plan)\b/i.test(n))return 'bill';
  if(/^(?:apple\.com\/bill|apple services|google|amazon channels|paypal|square|costco|walmart supercentre|unknown merchant)$/i.test(n)||/^(?:payments?|cash|transfers?|interac)\b/i.test(n))return 'skip';
  if(/^(?:presto|go transit|ttc|metrolinx|stm)\b/i.test(n))return 'transit';
  if(/^(?:uber|lyft|uber trip|taxi)$/i.test(n)&&t.category==='Transport')return 'rides';
  if(/^air canada$/i.test(n))return 'air';
  if(/^(?:petro-canada|esso|shell|pioneer gas|canadian tire gas)\b/i.test(n))return 'fuel';
  if(t.category==='Dining')return 'dining';
  if(t.category==='Groceries')return 'grocery';
  if(t.category==='Travel'||/\b(?:taxi|customs|hostel|hotel|airlines?|airways)\b/i.test(n))return 'travel';
  if(t.review||t.category==='Other'||t.category==='Bills')return 'skip';
  return 'general'
 }
 function estimate(s,day,n=3){
  if(![3,6,12].includes(n))n=3;
  const prefs=validate(s.rewards),end=day.slice(0,7),start=period(end,-n);
  const settings=new Map(prefs.accounts.map(a=>[a.name,a.id]));
  const rules=new Map(prefs.rules.map(r=>[r.name,r]));
  const accountIds=new Map(),grouped=new Map(),byCard=new Map(),all=[];
  const wallet=new Set(),ignored=[],unmapped=new Map();
  for(const row of s.transactions){
   if(row.date>day)continue;
   const id=settings.get(row.account)??infer(row.account);
   accountIds.set(row.account,id);
   if(id!=='skip'&&id!=='debit')wallet.add(id);
   if(row.date<start||!row.amount||skip.has(row.category))continue;
   if(id==='skip'){
    if(row.date<end)ignored.push(row);
    const label=clean(row.description).toLowerCase();
    if(row.amount>0&&(unmapped.get(label)||'')<row.date)unmapped.set(label,row.date);
    continue
   }
   if(!byCard.has(row.account))byCard.set(row.account,{account:row.account,id,rows:[],feeRows:[],interestRows:[]});
   const fee=feeType(row);
   if(row.date<end){
    const b=byCard.get(row.account);
    if(fee==='interest')b.interestRows.push(row);
    else if(fee)b.feeRows.push(row);
    else{b.rows.push(row);all.push(row)}
   }
   if(fee)continue;
   const key=clean(row.description).toLowerCase();
   if(!grouped.has(key))grouped.set(key,[]);
   grouped.get(key).push(row)
  }
  const cards=[...byCard.values()].map(b=>({...b,net:total(b.rows),fees:total(b.feeRows),interest:total(b.interestRows)})).sort((a,b)=>b.net-a.net);
  const items=[];
  for(const [key,rows] of grouped){
   rows.sort((a,b)=>b.date.localeCompare(a.date));
   const past=rows.filter(t=>t.date<end),last=rows.find(t=>t.amount>0);
   if(!past.length||!last)continue;
   const name=last.description,rule=rules.get(key),kind=rule?.kind||classify(last);
   const from=accountIds.get(last.account),spend=total(past);
   const billing=kind==='bill'||kind==='stream';
   const history=new Set(past.filter(t=>t.amount>0).map(t=>t.date.slice(0,7)));
   const age=(Date.parse(day)-Date.parse(last.date))/86400000;
   const annualCount=history.size;
   const charges=rows.filter(r=>r.amount>0).slice(0,3);
   const amounts=charges.map(r=>cents(r.amount)).sort((a,b)=>a-b);
   const typical=(amounts.length===2?(amounts[0]+amounts[1])/2:amounts[Math.floor(amounts.length/2)])/100;
   const similar=amounts.filter(a=>Math.abs(a-typical*100)<=Math.max(2,typical*10)).length>=2;
   const cadence=charges.slice(1).map((t,i)=>(Date.parse(charges[i].date)-Date.parse(t.date))/86400000);
   const once=billing&&cadence.length>0&&cadence.every(days=>days>=23&&days<=38);
   const monthly=once&&similar&&spend>0&&rows.every(t=>t.amount>0)?typical:spend/n;
   const settled=charges.length>1&&cents(charges[0].amount)===cents(charges[1].amount);
   const variable=billing&&(!similar||(!settled&&amounts.some(a=>Math.abs(a-typical*100)>typical*25)));
   const pointBase=once&&similar&&spend>0&&rows.every(t=>t.amount>0)?Math.round(typical):
     past.reduce((sum,t)=>sum+Math.sign(t.amount)*Math.round(Math.abs(t.amount)),0)/n;
   let reason='';
   if(kind==='skip')reason=rule?'Excluded by you':'Check what this merchant billed';
   else if((unmapped.get(key)||'')>=last.date)reason='Latest charge on an excluded account';
   else if(spend<=0||pointBase<0)reason='No positive net purchases';
   else if(annualCount<2)reason='Only one purchase month';
   else if(age>(billing?48:65))reason='No recent charge';
   else if(new Set(rows.filter(r=>r.date===last.date&&r.amount>0).map(r=>r.account)).size>1)reason='More than one card on the latest date';
   else if(!rule&&(variable||(billing&&!once)||rows.some(t=>t.review||classify(t)!==kind)))reason='Check the amount, frequency or category';
   else if(!rule&&from==='debit')reason='Check card acceptance, surcharges and lost discounts';
   else if(!rule&&kind==='travel')reason='Travel may be a one-off';
   const priorCards=new Set(past.map(t=>t.account));
   const noAmex=rule?.noAmex??(/(?:no frills|nofrills|loblaws|superstore|pc express|zehrs|costco)/i.test(name)&&!rows.some(t=>accountIds.get(t.account)==='amex'));
   const canadian=rule?.canadian??(rows.every(domestic)||kind==='transit'||kind==='stream');
   const candidateIds=[...wallet].filter(id=>!(id==='amex'&&noAmex));
   if(prefs.promo>0&&billing)candidateIds.push('promo');
   if(!candidateIds.includes(from))candidateIds.push(from);
   const fee=rule?.fee||0;
   const discount=kind==='bill'?'Assumes the issuer recognizes a recurring payment.':kind==='stream'?'Assumes a direct eligible Canadian streaming subscription.':'Merchant coding and acceptance can differ.';
   const item={name,key,kind,from,last,rows,past,spend,months:annualCount,monthly,pointBase,reason,billing,fee,noAmex,canadian,variable,discount,
    mixed:priorCards.size>1||!priorCards.has(last.account),candidateIds,rule,delta:0};
   items.push(item)
  }
  // Apply the same capacity model to both scenarios. Preserve existing
  // routing when an alternative does not improve the annual dollar value.
  function choice(item,id,used){
   const foreign=id==='amex'&&!item.canadian&&['fuel','rides','dining','grocery','stream','transit'].includes(item.kind);
   const q=Rates.quote(id,foreign?'general':item.kind,item.monthly,prefs,used,item.pointBase);
   const cost=id!==item.from?round(item.fee*12):0;
   return {...q,id,cost,net:round(q.value-cost)}
  }
  const active=items.filter(i=>!i.reason);
  const calc=(item,used)=>item.candidateIds.map(id=>choice(item,id,used))
    .sort((a,b)=>b.net-a.net||Number(b.id===item.from)-Number(a.id===item.from));
  for(const i of active)i.score=calc(i,{})[0].net-choice(i,i.from,{}).net;
  active.sort((a,b)=>b.score-a.score||b.monthly-a.monthly||a.key.localeCompare(b.key));
  let used={},baseline={};const net={MR:0,TD:0,Aeroplan:0,CAD:0};
  let before=0,after=0;
  for(const i of active){
   i.now=choice(i,i.from,baseline);baseline=i.now.next;
   i.options=calc(i,used);i.best=i.options[0];used=i.best.next;
   before+=cents(i.now.value);after+=cents(i.best.net);
   i.delta=round(i.best.net-i.now.value);
   net[i.now.unit]-=i.now.earned;net[i.best.unit]+=i.best.earned
  }
  // A scarce capped category can make one switch displace an existing bonus.
  // Suppress that portfolio instead of presenting a false gain.
  const displaced=active.some(i=>i.delta<0);
  if(displaced){for(const i of active){i.best=i.now;i.delta=0}after=before;for(const k in net)net[k]=0}
  items.sort((a,b)=>b.delta-a.delta||Number(!!a.reason)-Number(!!b.reason)||b.spend-a.spend);
  const moves=items.filter(i=>i.delta>0);
  const interest=cards.filter(c=>c.id!=='debit').reduce((s,c)=>s+cents(c.interest),0)/100;
  return {items,moves,active,accounts:[...accountIds].map(([name,id])=>({name,id,inferred:!settings.has(name)})),cards,interest,
    prefs,start,end,n,before:before/100,after:after/100,gain:(after-before)/100,net,displaced,ignored,all,spend:total(all)}
 }
 globalThis.Rewards=Object.freeze({blank,validate,infer,classify,estimate,kinds})
})();
