(() => {
  'use strict';
  const fmt=n=>money(n,true), cash=c=>fmt(c/100);
  const button=(a,label,v='')=>btn('flow'+a,label,'','link',v);
  const days=()=>Cashflow.calendar(state,today);
  const lowest=rows=>rows.reduce((a,b)=>b.low<a.low?b:a);
  const buffer=()=>Math.round(state.payday.buffer*100);
  const edit=()=>btn('paydayEdit','Update cash & bills','calendar','link');
  const setup=()=>Payday.calculate(state.payday,today).status!=='ready'?edit():state.payday.cadence?button('Setup','Set cash assumptions'):
    `<small>Choose a repeating payday for a 90-day estimate.</small>${edit()}`;
  const note='Includes listed payments and daily spending before deposits. Future months reserve planned goals, investments and annual funds on day one.';
  function panel(){
    const rows=days(), low=rows.length?lowest(rows):null;
    return `<section class="section planBlock flowBlock"><div class="row"><h2>90-day cash flow</h2>${button('Review','Match bills')}</div>
      ${low?`<div class="flowStats"><span>Lowest before deposits<strong class="${low.low<buffer()?'bad':''}">${cash(low.low)}</strong>${dateLabel(low.date)}</span>
        <span>Closing cash<strong>${cash(rows.at(-1).balance)}</strong>${dateLabel(rows.at(-1).date)}</span></div>
        <p>${low.low<buffer()?cash(buffer()-low.low)+' below your buffer. ':''}${note}</p>
        <div class="planLinks">${button('Days','View daily balances')}${button('Setup','Edit assumptions')}${edit()}</div>`:
        `<p>Confirm today’s cash and upcoming payments, then enter take-home pay and everyday spending to find your lowest balance and test a purchase.</p>${setup()}`}
      <div class="planLinks">${btn('guardrailsTest','When can I afford this?','Shopping','link')}${page==='Planning'?button('Score','Check forecast accuracy'):''}</div></section>`;
  }
  function configure(){
    modal('Daily cash assumptions',`<p>Starting with ${fmt(state.payday.cash)} today. Next deposit ${dateLabel(state.payday.next)}${state.payday.cadence?', repeating every '+state.payday.cadence+' days':' only'}. Monthly salary estimates and trial purchases stay separate.</p>
      ${num('pay','Net amount per deposit',state.flow.pay??'')}
      ${num('daily','Everyday spending per day',state.flow.daily??'')}
      <p>Include everyday costs outside your scheduled payments. Enter outstanding goals and annual reserves for this month in cash & bills. Later months reserve those automatically. Avoid repeating these reserves or counting card purchases again in statement payments.</p>
      <p>${note} Check dates and add missing payments for all 90 days.</p>
      <label class="check"><input type="checkbox" required>I reviewed the schedule and savings amounts.</label>
      ${submit('Calculate 90 days',edit())}`,v=>{
        state.flow=Cashflow.validate({...state.flow,pay:+v.pay,daily:+v.daily});
        save('Cash assumptions saved');
      });
  }
  function showDays(){
    const rows=days();
    if(!rows.length)return Payday.act('paydayEdit');
    const low=lowest(rows);
    const line=r=>`<div class="flowDay"><span>${dateLabel(r.date)}
      <small>${[...r.bills.map(b=>esc(b.name)+' −'+fmt(b.amount)),r.reserve?'Savings −'+cash(r.reserve):'',r.pay?'Deposit +'+cash(r.pay):''].filter(Boolean).join(' · ')}</small></span>
      <span><b>${cash(r.balance)}</b><small class="${r.low<buffer()?'bad':''}">Low ${cash(r.low)}</small></span></div>`;
    modal('Daily balances',`<p>Opening ${fmt(state.payday.cash)} · Buffer ${cash(buffer())} · Daily cost ${fmt(state.flow.daily)}</p>
      <p>${note} Closing balances assume deposits clear by day’s end.</p>
      ${[...new Set(rows.map(r=>r.date.slice(0,7)))].map(m=>`<details ${low.date.startsWith(m)?'open':''}><summary>${mName(m)}</summary>
      ${rows.filter(r=>r.date.startsWith(m)).map(line).join('')}</details>`).join('')}
      <div class="planLinks">${edit()}${button('Setup','Edit assumptions')}</div>`);
  }
  function purchase(price){
    const rows=days();
    if(!rows.length)return `<p>For an estimated purchase date, set up 90-day cash flow.</p>${setup()}`;
    const result=Cashflow.affordable(rows,state.payday.buffer,price), low=lowest(rows);
    const text=low.low<buffer()?`Resolve the ${cash(buffer()-low.low)} gap on ${dateLabel(low.date)} first.`:
      result?`${result.date===today?'Today':dateLabel(result.date)} · ${cash(result.margin)} minimum above buffer after buying.`:'No date fits the next 90 days.';
    return `<div class="planExample"><span><strong>Earliest cash purchase</strong><small>${text} Assumes deposits have cleared and covers listed costs through ${dateLabel(rows.at(-1).date)}. Check category limits separately.</small>${button('Days','See cash flow')}</span></div>`;
  }
  function tasks(){
    const items=[],rows=days(),p=state.payday;
    const task=(action,label,detail,val='')=>items.push(btn(action,`<span class="grow"><strong>${esc(label)}</strong><small>${esc(detail)}</small></span>${ic('right',16)}`,'','plain planItem',val));
    const waiting=Ledger.count();
    if(waiting)task('nav',waiting===1?'1 thing needs a look':waiting+' things need a look','Mystery purchases, double charges and big changes','Review');
    if(rows.length&&lowest(rows).low<buffer()){
      const low=lowest(rows);
      task('flowDays',cash(buffer()-low.low)+' below buffer on '+dateLabel(low.date),'Review scheduled payments before deposits');
    }else if(p.cash!==null&&!rows.length)task(state.flow.pay===null&&p.asOf===today&&p.cadence?'flowSetup':'paydayEdit','Refresh daily cash flow','Confirm cash, bills and a repeating payday');
    if(state.inbox.held.length)task('nav','Review '+state.inbox.held.length+' incoming items','These are outside spending totals until accepted','Inbox');
    const count=Cashflow.matches(state,today).length;
    const late=p.commitments.filter(b=>b.due<today).length;
    if(count||late)task('flowReview','Check unpaid bills',count+' possible matches · '+late+' past due');
    const alerts=BillWatch.detect(state.transactions,today,state.billwatch);
    if(alerts.length)task('billwatchReview','Check a price increase',alerts[0].name+' · '+delta(alerts[0].change,true),alerts[0].id);
    const snap=state.flow.history.find(s=>s.month===add(current,-1));
    if(snap)task('flowScore','Review '+mName(snap.month),'Compare your saved forecast with recorded activity');
    if(!items.length)task('nav','Plan your next 90 days','Check bills, cash flow and purchase dates','Planning');
    return `<section class="section planBlock flowBlock"><div class="row"><h2>Action centre</h2>${link('Planning','Planning')}</div>
      ${items.slice(0,2).join('')}${items.length>2?`<details><summary>${items.length-2} more</summary>${items.slice(2).join('')}</details>`:''}</section>`;
  }
  function review(){
    const matches=Cashflow.matches(state,today);
    modal('Match bills',`<p>Compare unpaid bills with recorded expenses within seven days, and annual funds with payments in their due month. Verify each suggestion before linking.</p>
      ${matches.map(({b,t,same},i)=>btn('flowMatch',`<span class="grow"><strong>${esc(b.name)} · ${fmt(b.amount)} expected</strong>
        <small>${esc(t.description)} · ${esc(t.account)} · ${dateLabel(t.date)}</small>
        <span class="${same?'good':'bad'}">${fmt(t.amount)} recorded${same?'':' · amount differs'}</span></span>${ic('right')}`,'','plain planItem',i)).join('')||empty('No likely matches.')}
      ${state.payday.commitments.filter(b=>b.due<today).map(b=>`<p>Past due · ${esc(b.name)} · ${dateLabel(b.due)} · ${fmt(b.amount)}</p>`).join('')}
      ${edit()}`);
  }
  function match(i){
    const pair=Cashflow.matches(state,today)[i];
    if(!pair)return review();
    const {t,b}=pair;
    const next=b.monthly?Payday.nextDue(b):'';
    modal('Confirm payment',`<p>${esc(b.name)} · ${fmt(b.amount)} due ${esc(b.due)}</p>
      <p>${esc(t.description)} · ${fmt(t.amount)} on ${dateLabel(t.date)} · ${esc(t.account)}</p>
      ${b.fund?'<p>Cover up to the fund amount. Remove the link in Transactions if needed.</p>':
        `<p>Only confirm a fully paid bill. ${next?'Next payment moves to '+dateLabel(next):'Removes this unpaid commitment'}. To correct it, edit cash & bills and clear the match in Transactions.</p>
        ${num('cash','Confirm today’s cash after payment','','required')}`}
      ${submit(b.fund?'Link annual fund':'Confirm paid',button('Review','Back'))}`,v=>{
        if(!state.transactions.includes(t)||t.fundId||t.billMatched)throw Error('Review the updated transactions first.');
        if(b.fund){t.fundId=b.id;t.fundCap=b.amount}
        else{
          const commitments=[...state.payday.commitments];
          if(commitments[b.i]!==b.source)throw Error('Review the updated bill first.');
          if(next)commitments[b.i]={...b,due:next};else commitments.splice(b.i,1);
          if(state.payday.next<=today)throw Error('Refresh payday first.');
          state.payday=Payday.validate({...state.payday,asOf:today,cash:+v.cash,commitments});
          t.billMatched=true;
        }
        save('Payment matched');
      });
  }
  function score(){
    const list=state.flow.history;
    const finished=list.filter(s=>s.month<current);
    const errors=[];
    const comparison=finished.map(s=>{
      const actual=Cashflow.actual(state,s);
      if(actual.spend!==null)errors.push(Math.abs(actual.spend-s.spend));
      const row=(name,k)=>`<p>${name} · ${fmt(s[k])} planned<br>${actual[k]===null?'No records':fmt(actual[k])+' recorded · '+delta(actual[k]-s[k],true)+' vs plan'}</p>`;
      const drivers=actual.changes?.slice(0,3).map(x=>esc(x.category)+' '+delta(x.difference,true)).join(' · ');
      return `<details><summary>${mName(s.month)} · saved ${dateLabel(s.date)}</summary>${row('Income','pay')}${row('Regular spending','spend')}
        ${drivers?`<strong>Largest differences from ${s.basis==='budget'?'category budgets':'recent averages'}</strong><p>${drivers}</p>`:''}
        <small>Category comparisons use the original ${s.basis==='budget'?'limits':'averages'} before any adjustment for spending already recorded.</small></details>`;
    }).join('');
    return `<section id="flowScore" class="section planBlock flowBlock"><h2>Forecast accuracy</h2>
      <p>${errors.length?'Average absolute spending difference · '+fmt(errors.reduce((a,b)=>a+b,0)/errors.length)+' across '+errors.length+' months.':'Save a baseline to compare after month-end.'}</p>
      <small>One snapshot per month, including any spending already recorded. Excludes trials, gym benefit adjustments and covered annual payments. Missing records are skipped. Partial imports can distort results.</small>
      <div class="planLinks">${[current,add(current,1)].map(m=>list.some(s=>s.month===m)?`<small>${mName(m,true)} saved</small>`:button('Save','Save '+mName(m,true),m)).join('')}</div>${comparison}</section>`;
  }
  function snapshot(m){
    if(![current,add(current,1)].includes(m))return;
    const runs=forecastRuns(2),r=runs.regular.find(x=>x.month===m);
    const base=runs.basis==='budget'?state.budgets:runs.hist.byCategory;
    const targets=Object.fromEntries(expenses.map(c=>[c,Math.round((base[c]||0)*100)/100]));
    const record={date:today,month:m,basis:runs.basis,spend:r.spendBeforeBenefit,pay:r.net,targets};
    modal('Save '+mName(m)+' forecast',`<p>${fmt(record.pay)} income · ${fmt(record.spend)} regular spending based on ${runs.basis==='budget'?'budgets':'recent spending'}.</p>
      <p>Locks this forecast for comparison after month-end. Fiorino keeps the latest 36 months.</p>${submit('Save baseline')}`,()=>{
      const history=[record,...state.flow.history].sort((a,b)=>b.month.localeCompare(a.month)).slice(0,36);
      state.flow=Cashflow.validate({...state.flow,history});
      save('Forecast saved');
    });
  }
  function act(a,v){
    if(a==='flowScore'){
      navigate('Forecast');
      $('#flowScore')?.scrollIntoView({block:'center'});
    }
    if(a==='flowSetup')configure();
    if(a==='flowDays')showDays();
    if(a==='flowReview')review();
    if(a==='flowMatch')match(+v);
    if(a==='flowSave')snapshot(v);
  }
  globalThis.FlowView={panel,tasks,purchase,score,act};
})();
