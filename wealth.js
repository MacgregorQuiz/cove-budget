// Manual balances are deliberately separate from spending and goal records.
(() => {
  'use strict';
  const assets={cash:'Chequing & savings',investment:'Investments',asset:'Other asset'};
  const loans={card:'Credit card',credit:'Line of credit',loan:'Loan',mortgage:'Mortgage'};
  const kinds={...assets,...loans};
  const debt=a=>Object.hasOwn(loans,a.kind);
  const blank=()=>({accounts:[]});
  const last=a=>a.balances.at(-1);
  const cents=n=>Math.round(n*100);
  const positiveBalance=n=>Number.isFinite(n)&&n>=0&&n<=9999999999&&cents(n)/100===n;
  const check=(ok,msg)=>{if(!ok)throw Error(msg)};
  const validDate=d=>typeof d==='string'&&/^(19|20|21)\d\d-\d\d-\d\d$/.test(d)
    &&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;

  function validate(value,asOf=typeof today==='undefined'?'2199-12-31':today){
    if(value===undefined)return blank();
    check(Array.isArray(value?.accounts)&&value.accounts.length<=128,'Check the balance accounts.');
    const ids=new Set(),names=new Set();
    return {accounts:value.accounts.map(a=>{
      check(typeof a?.kind==='string'&&Object.hasOwn(kinds,a.kind),'Choose an account type.');
      check(typeof a.id==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(a.id)&&!ids.has(a.id),'Invalid or duplicate account ID.');
      ids.add(a.id);
      const name=typeof a.name==='string'?a.name.trim().replace(/\s+/g,' '):'';
      check(name&&name.length<=70,'Enter a nickname up to 70 characters.');
      check(!names.has(name.toLowerCase()),'An account with this nickname already exists. Update its balance or choose a different nickname.');
      names.add(name.toLowerCase());
      const apr=debt(a)?a.apr??null:null,payment=debt(a)?a.payment??null:null;
      check(apr===null||(Number.isFinite(apr)&&apr>=0&&apr<=1000),'Enter an APR from 0 to 1,000% or leave it blank.');
      check(payment===null||(positiveBalance(payment)&&payment>0),'Enter a positive monthly payment to the cent or leave it blank.');
      check(Array.isArray(a.balances)&&a.balances.length>0&&a.balances.length<=4096,'Check the balance history.');
      const dates=new Set();
      const balances=a.balances.map(b=>{
        check(validDate(b?.date)&&b.date<=asOf,'Choose a valid date no later than today.');
        check(!dates.has(b.date),'A balance already exists for this date. Edit the existing entry or choose a different date.');
        dates.add(b.date);
        check(positiveBalance(b.amount),'Use a positive amount or zero, with up to two decimals.');
        return {date:b.date,amount:b.amount};
      }).sort((a,b)=>a.date.localeCompare(b.date));
      return {id:a.id,name,kind:a.kind,apr,payment,balances};
    })};
  }

  // Replace each prior balance, never sum multiple snapshots of the same account.
  function timeline(w){
    const events=w.accounts.flatMap(a=>a.balances.map(b=>({...b,id:a.id,isDebt:debt(a)})));
    const active=new Map(),points=[];
    let held=0,owed=0;
    for(const e of events.sort((a,b)=>a.date.localeCompare(b.date))){
      const change=cents(e.amount)-(active.get(e.id)||0);
      active.set(e.id,cents(e.amount));
      if(e.isDebt)owed+=change;else held+=change;
      if(points.at(-1)?.date!==e.date)points.push({date:e.date,updated:0});
      const p=points.at(-1);
      Object.assign(p,{coverage:active.size,assets:held/100,debt:owed/100,net:(held-owed)/100});
      p.updated++;
    }
    return points;
  }
  function payoff(balance,apr,payment){
    if(balance===0)return {status:'paid',months:0,interest:0,total:0};
    if(!positiveBalance(balance)||!Number.isFinite(apr)||apr<0||apr>1000||!positiveBalance(payment)||!payment)return {status:'incomplete'};
    const start=cents(balance),pay=cents(payment);
    let remaining=start,interest=0;
    for(let month=1;month<=1200;month++){
      const charge=Math.round(remaining*apr/1200);
      if(charge>=pay)return {status:'insufficient',firstInterest:charge/100};
      interest+=charge;
      remaining+=charge;
      if(remaining<=pay)return {status:'projected',months:month,interest:interest/100,total:(start+interest)/100,finalPayment:remaining/100};
      remaining-=pay;
    }
    return {status:'long'};
  }
  function demo(m){
    const account=(kind,name,values,apr=null,payment=null)=>({id:uid(),name,kind,apr,payment,
      balances:values.map((amount,i)=>({date:add(m,i-values.length+1)+'-01',amount}))});
    return {accounts:[account('cash','Everyday savings',[3900,4300,3850,4400,5050,5290]),
      account('investment','Investment portfolio',[7300,7400,7810,8210,8530,8825]),
      account('loan','Vehicle loan',[8700,8400,8100,7800,7500,7200],6.5,350)]};
  }

  function summary(){
    const p=timeline(state.wealth??blank()).at(-1);
    if(!p)return '';
    return btn('nav',`${badge('savings')}<span class="grow"><strong>Net worth · ${money(p.net,true)}</strong>
      <small>Latest balances · ${dateLabel(p.date)}${p.updated<p.coverage?' · Mixed dates':''}</small></span>
      <span class="wealthSplit">${money(p.assets)} assets · ${money(p.debt)} debt</span>${ic('right',16)}`,'','wealthLink','Wealth');
  }
  const context='Fiorino uses each account’s latest balance on or before the selected date. It never adds transactions, goal amounts or opening cash to these balances.';
  const assumption='Estimates use APR divided by 12, fixed payments at month end and no new charges or fees. Actual interest and dates can differ. This does not schedule payments or change your forecast.';
  function amountAt(a,date){return a.balances.findLast(b=>b.date<=date)}
  function history(points){
    const monthly=[...new Map(points.map(p=>[p.date.slice(0,7),p])).values()].slice(-24);
    const hi=Math.max(0,...monthly.map(p=>p.net)),lo=Math.min(0,...monthly.map(p=>p.net));
    const pct=v=>100*(v-lo)/(hi-lo||1),zero=pct(0);
    const cell=p=>{
      const h=pct(p.net),label=dateLabel(p.date)+' · '+money(p.net,true);
      return `<button type="button" class="plain wealthColumn" title="${label}" aria-label="${label}" data-act="wealthPoint" data-val="${p.date}">
       <span style="bottom:${Math.min(zero,h)}%;height:${Math.abs(h-zero)}%" class="${p.net<0?'owing':''}"></span>
       <small>${mName(p.date.slice(0,7),true)}</small><b>${money(p.net)}</b></button>`;
    };
    return `<section class="wealthPlot"><h2>Net worth history</h2>
     <div class="wealthScroll" tabindex="0" role="region" aria-label="Monthly net worth">
     <div class="wealthBars"><i style="bottom:${zero}%"></i>${monthly.map(cell).join('')}</div></div>
     <small>Last update in each recorded month, up to 24 months. Choose a bar to check the balances. New accounts affect the total.</small></section>`;
  }
  function accountList(list,isDebt){
    const amount=a=>last(a).amount;
    const total=list.reduce((s,a)=>s+cents(amount(a)),0)/100;
    const rows=list.sort((a,b)=>amount(b)-amount(a)).map(a=>`<div class="wealthLine">
      ${btn('wealthInspect',`<span class="grow"><strong>${esc(a.name)}</strong><small>${kinds[a.kind]} · ${dateLabel(last(a).date)}</small></span><b>${money(amount(a),true)} ${ic('right',14)}</b>`,'','plain row',a.id)}
      ${total?bar(amount(a)/total*100,isDebt?'#d18355':'#2e4272'):''}
      ${btn('wealthBalance','Record balance','plus','link',a.id)}</div>`).join('');
    return `<section><div class="row wealthHeading"><h2>${isDebt?'Debts':'Assets'}</h2><strong>${money(total,true)}</strong></div>
      ${rows||empty(isDebt?'Add a card or loan to include outstanding debt.':'Add cash, investments or other assets you own.')}</section>`;
  }
  function estimate(a){
    const balance=last(a),p=payoff(balance.amount,a.apr,a.payment);
    if(p.status==='incomplete')return 'Enter an APR and monthly payment for a payoff estimate.';
    if(p.status==='paid')return 'Balance cleared.';
    if(p.status==='insufficient')return `At this payment, the balance would not fall. First month’s estimated interest is ${money(p.firstInterest,true)}.`;
    if(p.status==='long')return 'Payoff is beyond the 100-year calculation limit.';
    return `${mName(add(balance.date.slice(0,7),p.months),true)} · ${p.months} payment${p.months===1?'':'s'} · ${money(p.interest,true)} estimated interest · ${money(p.total,true)} total paid`;
  }
  function debtSection(list){
    if(!list.length)return '';
    return `<section class="section"><h2>Debt payoff estimates</h2>${list.map(a=>{
      const first=a.balances[0],b=last(a),change=(cents(b.amount)-cents(first.amount))/100;
      const status=a.apr==null?'APR unset':a.apr+'% APR',pay=a.payment?money(a.payment,true)+'/mo':'Payment unset';
      return btn('wealthEdit',`<span class="grow"><strong>${esc(a.name)}</strong>
       <small>${money(b.amount,true)} on ${dateLabel(b.date)} · ${status} · ${pay}</small>
       ${b.date!==first.date?`<small>${delta(change,true)} since ${dateLabel(first.date)}</small>`:''}
       <span class="wealthResult">${estimate(a)}</span></span>${ic('edit',16)}`,'','plain row entry wealthPay',a.id)
    }).join('')}<small>${assumption}</small></section>`;
  }
  function view(){
    const w=state.wealth??blank(),points=timeline(w),p=points.at(-1);
    const actions=`<div class="row wealthActions"><span>${p?'Update a balance when it changes. Open an account to see its history.':'Start with an account balance as of a date you know.'}</span>
     <div class="inline">${btn('wealthDebt','Add debt','plus')}${btn('wealthAsset','Add asset','plus','primary')}</div></div>`;
    const debts=w.accounts.filter(debt),owned=w.accounts.filter(a=>!debt(a));
    const lists=`<div class="wealthGrid section">${accountList(owned,false)}${accountList(debts,true)}</div>`;
    if(!p)return `${actions}<section class="wealthEmpty">${badge('savings')}<h2>What you own minus what you owe</h2>
      <p>Use account nicknames and balances in Canadian dollars. Enter each balance once, even if you’ve set money aside for a goal. Your chart starts with your first entry.</p></section>${lists}`;
    const prior=points.findLast(t=>t.date.slice(0,7)!==p.date.slice(0,7));
    const changed=prior&&prior.coverage===p.coverage?delta((cents(p.net)-cents(prior.net))/100,true)+' since '+dateLabel(prior.date):p.coverage+' tracked account'+(p.coverage===1?'':'s');
    const mixed=p.updated<p.coverage;
    const oldest=w.accounts.map(a=>last(a).date).sort()[0];
    return `${actions}<div class="wealthGrid"><section class="wealthTotal"><span>Latest net worth</span><b>${money(p.net,true)}</b><span>${changed}</span>
     <div><span>Assets <strong>${money(p.assets,true)}</strong></span><span>Debts <strong>${money(p.debt,true)}</strong></span></div>
     ${btn('wealthPoint',`${mixed?'Mixed dates · '+dateLabel(oldest)+' – ': 'As of '}${dateLabel(p.date)} ${ic('right',14)}`,'','plain',p.date)}</section>
     ${history(points)}</div>${lists}${debtSection(debts)}
     <section class="section"><h2>Balance history</h2><p>${context} Accounts with no recorded balance yet are excluded. To close an account and keep its history, record a zero balance.</p>
     <details><summary>All updates (${points.length})</summary>${points.reverse().map(t=>btn('wealthPoint',`<span>${dateLabel(t.date)}<small>${t.updated} of ${t.coverage} updated</small></span><strong>${money(t.net,true)} ${ic('right',14)}</strong>`,'','plain row entry',t.date)).join('')}</details></section>`;
  }

  function commit(accounts,msg){
    state.wealth=validate({accounts});
    save(msg);
  }
  function balanceFields(b={}){
    return `<div class="fields">${field('date','Balance date',b.date||today,'date','required min="1900-01-01" max="'+today+'"')}${num('amount','Balance (CAD)',b.amount??'')}</div>`;
  }
  function editAccount(a,isDebt){
    const nickname=field('name','Nickname',a?.name,'text','required maxlength="70" autocomplete="off"');
    const kind=select('wealthType',Object.entries(isDebt?loans:assets),a?.kind,'Account type');
    const rate=isDebt?`<div class="fields">${num('apr','APR % (optional)',a?.apr??'','min="0"')}${num('payment','Payment per month',a?.payment??'','min=".01"')}</div>`:'';
    const heading=(a?'Edit ':'Add ')+(isDebt?'debt':'asset');
    const left=a?btn('wealthRemove','Delete account','','link bad',a.id):'';
    modal(heading,`<p>Use a nickname only. ${isDebt?'Enter the amount owed as a positive balance. Leave the APR or payment blank if unknown.':'Use the current value in Canadian dollars.'}</p>
     ${nickname}<label>Type${kind}</label>${a?'':balanceFields()}${rate}
     ${isDebt?`<div class="notice" id="wealthPreview" aria-live="polite"></div><small>${assumption}</small>`:''}
     ${submit(a?'Save changes':heading,left)}`,v=>{
      const updated={name:v.name,id:a?.id||uid(),kind:v.wealthType,balances:a?.balances||[{date:v.date,amount:+v.amount}],
       apr:v.apr?+v.apr:null,payment:v.payment?+v.payment:null};
      const list=state.wealth?.accounts||[];
      commit(a?list.map(r=>r.id===a.id?updated:r):[...list,updated],a?'Account updated':'Account added');
    });
    if(isDebt){
      const form=dialog.querySelector('form');
      form.oninput=()=>{
        const val=name=>form.elements.namedItem(name).value;
        const b=a?last(a):{date:val('date'),amount:val('amount')?+val('amount'):null};
        const info=validDate(b.date)&&positiveBalance(b.amount)?estimate({balances:[b],apr:val('apr')?+val('apr'):null,payment:val('payment')?+val('payment'):null}):'Add a balance, APR and payment to estimate your payoff.';
        dialog.querySelector('#wealthPreview').textContent=info;
      };
      form.oninput();
    }
  }
  function editBalance(a,b){
    const previous=last(a);
    modal(b?'Edit balance':'Record balance',`<p>${esc(a.name)} · Latest ${money(previous.amount,true)} on ${dateLabel(previous.date)}. Enter the full ${debt(a)?'amount owed':'account value'} on this date.</p>
      ${balanceFields(b)}${!b&&previous.date===today?btn('wealthBalance','Edit today’s existing balance','edit','link',a.id+'|'+today):''}
      ${submit('Save balance',b&&a.balances.length>1?btn('wealthRemoveBalance','Delete entry','','link bad',a.id+'|'+b.date):'')}`,v=>{
      const balances=a.balances.filter(r=>r.date!==b?.date).concat({date:v.date,amount:+v.amount});
      commit(state.wealth.accounts.map(r=>r.id===a.id?{...a,balances}:r),'Balance saved');
    });
  }
  function inspect(a){
    modal(a.name,`<p>${kinds[a.kind]} · ${money(last(a).amount,true)} as of ${dateLabel(last(a).date)}</p>
     <div class="inline wealthInspect">${btn('wealthEdit','Edit account','edit','',a.id)}${btn('wealthBalance','Record balance','plus','primary',a.id)}</div>
     ${[...a.balances].reverse().map(b=>btn('wealthBalance',`<span>${dateLabel(b.date)}</span><strong>${money(b.amount,true)} ${ic('edit',15)}</strong>`,'','plain row entry',a.id+'|'+b.date)).join('')}`);
  }
  function point(date){
    const p=timeline(state.wealth).find(t=>t.date===date);
    if(!p)return;
    const entries=state.wealth.accounts.map(a=>{
      const b=amountAt(a,date);
      return btn('wealthInspect',`<span class="grow"><strong>${esc(a.name)}</strong><small>${b?dateLabel(b.date)+(b.date===date?'':' · carried forward'):'No balance yet'}</small></span><b>${b?money((debt(a)?-1:1)*b.amount,true):'—'} ${ic('right',14)}</b>`,'','plain row entry wealthPay',a.id);
    }).join('');
    modal('Balances · '+dateLabel(date),`<h2>${money(p.net,true)} net worth</h2><p>${context}</p>${entries}`);
  }
  function remove(a,b){
    if(b&&a.balances.length===1)return;
    const label=b?'balance from '+dateLabel(b.date):'account and all its balances';
    modal('Delete '+(b?'balance':'account')+'?',`<p>Remove the ${label} for ${esc(a.name)} from the net worth history? Recorded transactions stay unchanged.</p>${submit('Delete',btn('close','Cancel'))}`,()=>{
      const list=state.wealth.accounts;
      commit(b?list.map(r=>r.id===a.id?{...a,balances:a.balances.filter(x=>x.date!==b.date)}:r):list.filter(r=>r.id!==a.id),'Removed');
    });
  }
  function act(action,value=''){
    if(action==='wealthAsset'||action==='wealthDebt')return editAccount(null,action==='wealthDebt');
    if(action==='wealthPoint')return point(value);
    const [id,date]=value.split('|'),a=state.wealth?.accounts.find(x=>x.id===id);
    if(!a)return;
    const b=a.balances.find(x=>x.date===date);
    if(action==='wealthInspect')inspect(a);
    if(action==='wealthEdit')editAccount(a,debt(a));
    if(action==='wealthBalance'&&(!date||b))editBalance(a,b);
    if(action==='wealthRemove')remove(a);
    if(action==='wealthRemoveBalance'&&b)remove(a,b);
  }
  globalThis.Wealth={blank,validate,view,summary,act,timeline,payoff,demo};
})();
