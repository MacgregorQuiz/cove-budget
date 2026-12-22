// Monday–Sunday reports use calendar days, so a daylight saving change cannot
// move a transaction into a different week. All arithmetic below uses CAD cents.
(() => {
  'use strict';
  const dayMs = 86400000;
  const weekday = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  const expenses = new Set(['Housing','Social','Groceries','Dining','Shopping','Transport',
    'Travel','Health','Bills','Entertainment','Education','Other']);
  const flexible = new Set(['Dining','Social','Shopping','Entertainment']);
  const iso = day => new Date(day * dayMs).toISOString().slice(0,10);
  const dayIndex = value => {
    if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(value)) return NaN;
    const n = Date.parse(value+'T00:00:00Z') / dayMs;
    return Number.isInteger(n) && iso(n)===value ? n : NaN;
  };
  const monday = day => day - ((day+3)%7+7)%7;
  const amount = row => Math.round(row.amount * 100);
  const total = rows => rows.reduce((a,r)=>a+amount(r),0);
  const dollars = cents => Math.round(cents)/100 || 0;
  const group = (rows, key) => {
    const groups = new Map();
    for (const row of rows) {
      const label = key(row);
      if (!groups.has(label)) groups.set(label,[]);
      groups.get(label).push(row);
    }
    return groups;
  };

  // Allocate fractional cents to keep displayed changes additive across categories.
  function movements(now, prior, n, key) {
    const a=group(now,key), b=group(prior,key);
    let remainder=n?Math.round(total(prior)/n):0;
    const out=[...new Set([...a.keys(),...b.keys()])].map(name=>{
      const rows=a.get(name)||[], previous=b.get(name)||[];
      const before=total(previous), mean=n?Math.floor(before/n):0;
      remainder-=mean;
      return {name,rows,previous,mean,fraction:n?before-mean*n:0};
    });
    out.sort((x,y)=>y.fraction-x.fraction);
    for (let i=0;i<remainder;i++) out[i].mean++;
    return out.map(({name,rows,previous,mean})=>{
      const net=total(rows);
      return {name,rows,previous,spend:dollars(net),average:n?dollars(mean):null,
        change:n&&now.length?dollars(net-mean):null};
    }).sort((x,y)=>(y.change??y.spend)-(x.change??x.spend));
  }

  // offset 0 = latest finished week, 1 = the week before that.
  function analyse(transactions,asOf,weekOffset=0) {
    const day=dayIndex(asOf);
    if (!Number.isInteger(day)||!Number.isInteger(weekOffset)||weekOffset<0||weekOffset>50000) throw RangeError('Invalid week');
    const completed=monday(day)-7, start=completed-7*weekOffset;
    const weeks=new Map(), deposits=[], invested=[];
    let latest=null, lastPurchase=null;
    for (const t of transactions) {
      if (!Number.isFinite(t.amount)||!Number.isSafeInteger(amount(t))||!amount(t)) continue;
      const when=dayIndex(t.date);
      if (!Number.isInteger(when)||when>day) continue;
      if (!latest||latest<t.date) latest=t.date;
      const w=monday(when);
      if (expenses.has(t.category)) {
        if (!lastPurchase||lastPurchase<t.date) lastPurchase=t.date;
        if (w>completed) continue;
        if (!weeks.has(w)) weeks.set(w,[]);
        weeks.get(w).push(t);
      } else if (w===start) {
        if (t.category==='Income') deposits.push(t);
        if (t.category==='Investments') invested.push(t);
      }
    }
    const active=[...weeks.keys()].sort((a,b)=>b-a);
    const priorStarts=active.filter(x=>x<start).slice(0,4);
    const rows=weeks.get(start)||[], prior=priorStarts.flatMap(w=>weeks.get(w));
    const n=priorStarts.length, net=total(rows), previous=n?Math.round(total(prior)/n):null;
    const days=weekday.map((name,i)=>{
      const date=iso(start+i), charges=rows.filter(r=>r.date===date);
      return {name,date,rows:charges,spend:charges.length?dollars(total(charges)):null};
    });
    const categories=movements(rows,prior,n,t=>t.category);
    for (const c of categories) {
      const merchants=movements(c.rows,c.previous,n,t=>globalThis.Drivers.merchant(t.description));
      c.lead=merchants.find(m=>m.spend>0&&(c.change>0?m.change>0:true))||null;
    }
    const accounts=new Set(rows.map(t=>t.account));
    const absent=new Set(prior.map(r=>r.account).filter(a=>!accounts.has(a)));
    return {
      start:iso(start), end:iso(start+6), latest, lastPurchase, offset:weekOffset,
      activeOffset:active.length?(completed-active[0])/7:null,
      oldestOffset:active.length?(completed-active.at(-1))/7:null,
      rows,days,categories,priorWeeks:priorStarts.map(iso),
      spend:rows.length?dollars(net):null, average:n?dollars(previous):null,
      change:n&&rows.length?dollars(net-previous):null,
      purchases:dollars(total(rows.filter(r=>r.amount>0))),
      refunds:dollars(-total(rows.filter(r=>r.amount<0))),
      income:deposits.length?dollars(-total(deposits)):null,
      invested:invested.length?dollars(total(invested)):null,
      accounts:accounts.size,missingAccounts:absent.size
    };
  }

  // Floating wall-clock time keeps the reminder at 08:00 in the calendar's local zone.
  function reminder(asOf,stamp=new Date()) {
    const next=iso(monday(dayIndex(asOf))+7).replace(/-/g,'');
    return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Cove//Weekly Review//EN','CALSCALE:GREGORIAN',
      'BEGIN:VEVENT','UID:weekly-review@cove-budget.vercel.app',
      'DTSTAMP:'+stamp.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,''),
      'DTSTART:'+next+'T080000','DURATION:PT15M','RRULE:FREQ=WEEKLY;BYDAY=MO',
      'CLASS:PRIVATE','TRANSP:TRANSPARENT','SUMMARY:Review the week in Fiorino',
      'DESCRIPTION:Open Fiorino at https://cove-budget.vercel.app/#weekly',
      'URL:https://cove-budget.vercel.app/#weekly','BEGIN:VALARM','TRIGGER:PT0M',
      'ACTION:DISPLAY','DESCRIPTION:Open your weekly review','END:VALARM',
      'END:VEVENT','END:VCALENDAR',''].join('\r\n');
  }

  const localDay=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Toronto'});
  const dateSpan=w=>(w.start.slice(0,4)===w.end.slice(0,4)?dateLabel(w.start).replace(/, \d{4}$/,''):dateLabel(w.start))+' – '+dateLabel(w.end);
  const fmt=n=>n==null?'—':money(n,true);
  const diff=n=>n==null?'—':delta(n,true);
  const tone=n=>n>0?'bad':n<0?'good':'';
  const reviewTable=rows=>table(rows).replaceAll('data-act="detail"','data-act="weeklyCategory"');
  let offset=0, lastWeek=null;
  function report(reset=false) {
    const today=localDay(), key=monday(dayIndex(today));
    if (reset||lastWeek!==key) offset=0;
    lastWeek=key;
    return analyse(state.transactions,today,offset);
  }
  function summary() {
    const w=report(true);
    return btn('weeklyOpen',`${badge('calendar')}<span class="grow"><strong>Weekly review · ${dateSpan(w)}</strong>
      <small>${w.spend==null?'No expenses recorded for this week':fmt(w.spend)+' net spending'+(w.change===null?'':' · '+diff(w.change)+' vs usual')}</small></span>${ic('right',16)}`,'','plain wkLink');
  }

  function dayChart(w) {
    const values=w.days.map(d=>d.spend||0);
    const high=Math.max(0,...values), low=Math.min(0,...values), span=(high-low)||1;
    const base=-low*100/span;
    return `<section><h2>Where the week went</h2><p>Choose a day to review its purchases and credits.</p>
    <div class="wkPlot"><div class="wkZero" style="bottom:${base}%"></div>
    ${w.days.map(d=>{
      const v=d.spend||0;
      const caption=dateLabel(d.date)+' · '+(d.spend==null?'No recorded expenses':fmt(v));
      return `<button type="button" class="plain wkDay" data-act="weeklyDay" data-val="${d.date}" aria-label="${caption}" title="${caption}">
        ${d.spend===null?'':`<i class="${v<0?'wkCredit':''}" style="bottom:${base+Math.min(v,0)*100/span}%;height:${Math.abs(v)*100/span}%"></i>`}
        <span>${d.name}<small>${d.spend===null?'—':money(v,Math.abs(v)<1)}</small></span>
      </button>`
    }).join('')}</div>
    <small>Net of credits. A dash indicates no entries. Purple bars show net refunds.</small></section>`;
  }

  function prompt(w) {
    const picked=w.categories.find(c=>c.change>0&&flexible.has(c.name)&&c.lead);
    if (picked) {
      const lead=picked.lead;
      const target=dollars(Math.min(Math.floor(Math.round(picked.change*100)/2),Math.round(lead.spend*100)));
      return `<section class="wkPrompt"><h2>One thing to try</h2>
        <p>${picked.name} ran ${fmt(picked.change)} above your weekly average. ${esc(lead.name)} accounted for ${fmt(lead.spend)} in net spending.</p>
        <p>${target>0?'Review the charges and choose whether you could skip '+fmt(target)+' of that spending in a similar week.':'Review the purchases to see which you would repeat.'}</p>
        ${btn('weeklyCategory','Review '+picked.name,'arrow','link',picked.name)}</section>`;
    }
    const top=[...w.rows].filter(r=>r.amount>0).sort((a,b)=>b.amount-a.amount)[0];
    if (!top) return '<section class="wkPrompt"><h2>Check the credits</h2><p>Only credits were recorded. Check that they match the original purchases and your accounts are up to date.</p></section>';
    return `<section class="wkPrompt"><h2>Largest purchase</h2><p>${esc(Drivers.merchant(top.description))} · ${money(top.amount,true)} on ${dateLabel(top.date)}</p>
      <p>Check the category and decide whether to budget for this again next week.</p>
      ${btn('weeklyDay','Review that day','arrow','link',top.date)}</section>`;
  }

  function view() {
    const w=report();
    const history=w.priorWeeks.length;
    const rows=w.categories.filter(c=>c.rows.length||c.average).map(c=>btn('weeklyCategory',
      `<span class="grow"><strong>${c.name}</strong><small>${c.lead?esc(c.lead.name)+(c.lead.change===null?'':' · '+diff(c.lead.change)):'No positive merchant total'}</small></span>
      <span>${fmt(c.spend)}</span><span>${fmt(c.average)}</span><b class="${tone(c.change)}">${diff(c.change)}</b>${ic('right',14)}`,
      '','plain wkMove',c.name)).join('');
    return `<section class="wkHeader"><div class="row"><div class="inline">
      ${w.oldestOffset!==null&&offset<w.oldestOffset?iconBtn('weeklyPrev','left','Previous week'):''}
      <h2>${dateSpan(w)}</h2>${offset?iconBtn('weeklyNext','right','Next week'):''}</div>
      <div class="inline">${offset?btn('weeklyOpen','Last completed week','calendar','link'):''}
      ${w.activeOffset!==null&&w.activeOffset!==offset?btn('weeklyActive','Latest with expenses','arrow','link'):''}</div></div>
      ${w.spend===null?empty('No expenses recorded for this completed week.'):`<div class="stats">${stat('Net spending',fmt(w.spend))}${stat('Prior average',fmt(w.average))}${stat('Change',diff(w.change),tone(w.change))}</div>
      <div class="wkFacts"><span>Purchases <b>${fmt(w.purchases)}</b></span><span>Refunds <b>${fmt(w.refunds)}</b></span><span>Income <b>${fmt(w.income)}</b></span><span>Investments <b>${fmt(w.invested)}</b></span></div>`}
      <p>${w.lastPurchase?'Latest expense entry on '+dateLabel(w.lastPurchase)+'. ':'No expense data yet. '}${w.missingAccounts?'Fewer accounts have spending records than in the comparison weeks. ':''}A missing deposit or purchase can make this report incomplete.</p>
      <details><summary>${history?'Comparison weeks ('+history+')':'How weeks are compared'}</summary>
      <p>Up to four earlier Monday–Sunday weeks with expenses are averaged. Weeks without expenses are skipped. Transfers, income and investments are excluded from spending. A dash means no records.</p>
      ${w.priorWeeks.map(date=>`<small>${dateSpan({start:date,end:iso(dayIndex(date)+6)})}</small>`).join('')}</details></section>
      ${w.spend===null?'':`<div class="grid section">${dayChart(w)}${prompt(w)}</div>
      <section class="section"><h2>Category changes</h2><p>Open a category for its charges and earlier activity. Merchant changes are included in the category totals.</p>
        <div class="wkMove wkLabels"><span>Category</span><span>Week</span><span>Average</span><span>Change</span><i></i></div>${rows}</section>`}
      <section class="section wkCalendar"><h2>Monday review</h2><p>This report rolls forward every Monday. Add the calendar file to receive a weekly reminder at 8 a.m. local time. It contains only a link and a reminder, with no financial data.</p>
      <div class="inline weekActions">${btn('progressWeek',Progress.score(state,today).currentWeek.review?'Check-in complete':'Weekly check-in','Progress','primary')}${btn('weeklyReminder','Download reminder (.ics)','calendar')}</div></section>`;
  }

  function act(action, value) {
    if (action==='weeklyOpen') { offset=0; navigate('Weekly'); return; }
    if (action==='weeklyReminder') {
      const a=document.createElement('a');
      a.href=URL.createObjectURL(new Blob([reminder(localDay())],{type:'text/calendar;charset=utf-8'}));
      a.download='Fiorino-Weekly.ics';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);return;
    }
    const w=report();
    if (action==='weeklyDay') {
      const d=w.days.find(t=>t.date===value);
      if (d) modal(dateLabel(d.date),`<strong>${fmt(d.spend)} net spending</strong>${reviewTable(d.rows)}`,null,true);
      return;
    }
    if (action==='weeklyCategory') {
      const c=w.categories.find(t=>t.name===value);
      if (c) modal(c.name+' · '+dateSpan(w),`<strong>${fmt(c.spend)} net spending</strong>${reviewTable(c.rows)}${c.previous.length?`<details><summary>Earlier charges (${c.previous.length})</summary>${reviewTable(c.previous)}</details>`:''}`,null,true);
      return;
    }
    if (action==='weeklyPrev'&&offset<w.oldestOffset) offset++;
    else if (action==='weeklyNext'&&offset) offset--;
    else if (action==='weeklyActive'&&w.activeOffset!==null) offset=w.activeOffset;
    else return;
    render();
  }

  // app.js refreshes the Toronto calendar on focus, visibility and day changes.
  globalThis.Weekly={analyse,summary,view,act,reminder};
})();
