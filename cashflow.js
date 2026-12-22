// All cash math is in CAD cents. Dates are Toronto calendar days, never local timestamps.
(() => {
  'use strict';
  const cents = x => Math.round(100*x);
  const iso = ms => new Date(ms).toISOString().slice(0,10);
  const day = 86400000;
  const blank = () => ({pay:null,daily:null,history:[]});
  function validate(value=blank()){
    const amount=x=>Number.isFinite(x)&&x>=0&&x<=9999999999&&cents(x)/100===x;
    const check=b=>{if(!b)throw Error('Check daily cash amounts and saved forecasts.')};
    check(value && ((value.pay===null&&value.daily===null)||(amount(value.pay)&&amount(value.daily))));
    check(Array.isArray(value.history)&&value.history.length<=36);
    const seen=new Set();
    const history=value.history.map(({date,month,pay,spend,basis,targets={}})=>{
      check(typeof date==='string'&&/^\d{4}-\d\d-\d\d$/.test(date)&&Number.isFinite(Date.parse(date))&&iso(Date.parse(date))===date);
      check([date.slice(0,7),Forecast.monthAdd(date.slice(0,7),1)].includes(month)&&!seen.has(month));
      check(['budget','history'].includes(basis)&&amount(pay)&&amount(spend));
      seen.add(month);
      check(targets&&typeof targets==='object'&&!Array.isArray(targets)&&Object.keys(targets).length<=50);
      for(const [k,n] of Object.entries(targets))check(/^[A-Z][a-z]{1,30}$/.test(k)&&typeof n==='number'&&amount(Math.abs(n)));
      return {month,date,pay,spend,basis,targets:{...targets}};
    });
    return {pay:value.pay,daily:value.daily,history};
  }
  function calendar(s,date){
    const p=Payday.calculate(s.payday,date), cfg=s.flow;
    if(p.status!=='ready'||cfg.pay===null||!s.payday.cadence)return [];
    const start=Date.parse(date), first=Date.parse(p.next);
    const rows=Array.from({length:90},(_,i)=>{
      const ms=start+i*day, d=iso(ms), elapsed=(ms-first)/day;
      const paid=elapsed===0||(elapsed>0&&s.payday.cadence&&elapsed%s.payday.cadence===0);
      return {date:d,pay:paid?cents(cfg.pay):0,bills:[],daily:cents(cfg.daily),reserve:0};
    });
    for(const item of s.payday.commitments){
      const last=rows.at(-1).date;
      // Carry missed instalments forward. Always anchor to the original day (Jan 31 → Feb 28 → Mar 31).
      let due=item.due;
      while(due<=last){
        rows[Math.max(0,(Date.parse(due)-start)/day)].bills.push({...item,due});
        if(!item.monthly)break;
        due=Payday.nextDue({...item,due});
      }
    }
    const plans=Forecast.project(s,date.slice(0,7),4);
    let balance=cents(p.cash);
    for(const r of rows){
      // Current unpaid savings are explicit Payday commitments. Later months use the plan.
      if(r.date>date&&r.date.endsWith('-01')){
        const m=plans.find(x=>x.month===r.date.slice(0,7));
        r.reserve=cents(m.goals)+cents(m.investment)+cents(m.funds||0);
      }
      r.out=r.daily+r.reserve+r.bills.reduce((n,b)=>n+cents(b.amount),0);
      r.low=balance-r.out;
      balance=r.balance=r.low+r.pay;
    }
    return rows;
  }
  function affordable(rows,buffer,price){
    if(!rows.length||!Number.isFinite(price)||price<=0)return null;
    const floor=cents(buffer), cost=cents(price);
    // Never recommend buying through an existing gap. Buy after any same-day deposit.
    if(rows.some(r=>r.low<floor))return null;
    let room=Infinity, result=null;
    for(let i=rows.length-1;i>=0;i--){
      const r=rows[i];
      room=Math.min(room,r.balance-floor);
      if(room>=cost)result={date:r.date,margin:room-cost};
      room=Math.min(room,r.low-floor);
    }
    return result;
  }
  const key=x=>x.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  function matches(s,date){
    const month=date.slice(0,7);
    const pending=s.payday.commitments.flatMap((b,i)=>b.kind==='bill'?[{...b,i,source:b}]:[]);
    for(const f of s.funds){
      if(Forecast.fundMonth(f,month).due===month&&!s.transactions.some(t=>t.fundId===f.id&&t.date.startsWith(month)))
        pending.push({...f,fund:true});
    }
    const list=[];
    for(const t of s.transactions){
      if(t.date>date||t.amount<=0||t.fundId||t.billMatched||['Transfers','Investments','Income'].includes(t.category))continue;
      const desc=key(t.description);
      if(!desc)continue;
      for(const b of pending){
        const distance=(Date.parse(t.date)-Date.parse(b.due))/day;
        if(b.fund?!t.date.startsWith(month):Math.abs(distance)>7)continue;
        const name=key(b.name), same=cents(t.amount)===cents(b.amount);
        if(!name||!(name===desc||(name.length>=4&&(' '+desc+' ').includes(' '+name+' '))))continue;
        list.push({t,b,same});
      }
    }
    return list;
  }
  function actual(s,snap){
    const rows=s.transactions.filter(t=>t.date.startsWith(snap.month));
    const regular=Forecast.regularExpenses(s,rows,true);
    const total=(arr,sign)=>arr.length?arr.reduce((n,t)=>n+sign*cents(t.amount),0)/100:null;
    const purchases=regular.filter(t=>!['Investments','Income','Transfers'].includes(t.category));
    const result={pay:total(rows.filter(t=>t.category==='Income'),-1),spend:total(purchases,1)};
    if(purchases.length&&snap.targets){
      result.changes=Object.entries(snap.targets).map(([category,target])=>{
        const recorded=total(purchases.filter(t=>t.category===category),1)||0;
        return {category,difference:(cents(recorded)-cents(target))/100};
      }).filter(x=>x.difference).sort((a,b)=>Math.abs(b.difference)-Math.abs(a.difference));
    }
    return result;
  }
  globalThis.Cashflow={blank,validate,calendar,affordable,matches,actual};
})();
