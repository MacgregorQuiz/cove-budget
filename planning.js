// Rules and annual reserves are plan records. Evaluating a suggestion never moves cash.
(() => {
  'use strict';
  const cents = n => Math.round(n * 100);
  const amount = n => Number.isFinite(n) && n >= 0 && n <= 9999999999 && cents(n)/100 === n;
  const fmt = n => money(n,true);
  const blank = () => [];
  function records(list, read) {
    if (list === undefined) return [];
    if (!Array.isArray(list) || list.length > 100) throw Error('Use up to 100 entries.');
    const ids = new Set();
    return list.map(item => {
      if (!Progress.validId(item?.id) || ids.has(item.id)) throw Error('Check the planning records.');
      ids.add(item.id);
      return {id:item.id, ...read(item)};
    });
  }
  function rules(list) {
    return records(list, ({categories,limit,warn,pause}) => {
      if (!Array.isArray(categories) || !categories.length || !categories.every(c=>expenses.includes(c)) ||
          new Set(categories).size!==categories.length) throw Error('Choose one or more spending categories.');
      if (!amount(limit) || !limit) throw Error('Enter a positive monthly limit in dollars and cents.');
      if (![50,75,80,90,100].includes(warn) || (pause!=='' && !expenses.includes(pause))) throw Error('Check the reminder settings.');
      return {categories:[...categories],limit,warn,pause};
    });
  }
  const validMonth = m => typeof m==='string' && /^(19|20|21)\d\d-(0[1-9]|1[0-2])$/.test(m);
  function funds(list) {
    return records(list, ({name,amount:cost,saved,start,due}) => {
      if (typeof name!=='string'||!name.trim()||name.length>80) throw Error('Give the bill a short name.');
      if (!amount(cost)||!cost||!amount(saved)||saved>cost) throw Error('Check the annual cost and starting balance. Use dollars and cents.');
      if (!validMonth(start)||!validMonth(due)||due<start||Forecast.duration(start,due)>12) throw Error('Choose a due month within a year.');
      return {name:name.trim(),amount:cost,saved,start,due};
    });
  }
  function replace(key,old,item,priorBill) {
    const list=state[key];
    const next=old?list.map(v=>v===old?item:v):[...list,item];
    state[key]=modules[key].validate(next);
    if(priorBill){
      priorBill.fundId=item.id;
      priorBill.fundCap=priorBill.amount;
    }
    save(old?'Plan updated':'Added to your plan');
  }
  function remove(key, item) {
    const fund=key==='funds';
    modal(fund?'Remove this fund?':'Remove this guardrail?',`<p>${esc(fund?item.name:item.categories.join(' + '))} will leave your plan. ${fund?'Cash projections will no longer reserve money or offset linked payments. ':''}Your purchases will stay in Transactions.</p>
      ${submit('Remove',btn('close','Cancel'))}`,()=>{
      state[key]=state[key].filter(x=>x!==item);
      if(fund)for(const row of [...state.transactions,...state.excluded])if(row.fundId===item.id){
        delete row.fundId;
        delete row.fundCap;
      }
      save('Removed from your plan');
    });
  }

  function evaluate(list,rows,date,preview=null) {
    const totals=new Map(), month=date.slice(0,7);
    for(const t of rows){
      if(t===preview?.old||!t.date.startsWith(month)||t.date>date)continue;
      totals.set(t.category,(totals.get(t.category)||0)+cents(t.amount));
    }
    return list.map(rule=>{
      const matches=rule.categories.includes(preview?.category);
      const spent=rule.categories.reduce((n,c)=>n+(totals.get(c)||0),0)+(matches?cents(preview.amount):0);
      const cap=cents(rule.limit);
      const status=spent>=cap?'limit':spent*100>=cap*rule.warn?'near':'open';
      return {rule,spent:spent/100,left:(cap-spent)/100,status,
        relevant:matches||!!(rule.pause&&rule.pause===preview?.category&&status==='limit')};
    });
  }
  const assess = preview => evaluate(state.guardrails,state.transactions,today,preview);
  function message({rule,left,status}) {
    const balance=left===0?'Limit reached':fmt(Math.abs(left))+(left<0?' over':' left');
    return balance+(status==='limit'&&rule.pause?' · Pause '+rule.pause:'');
  }
  function advice(category,value,old) {
    if(!state.guardrails.length||!amount(value)||!value)return '';
    return assess({category,amount:value,old}).filter(r=>r.relevant).map(r=>
      `<div class="ruleNote ${r.status!=='open'?'isWarm':''}"><b>${r.rule.categories.join(' + ')}</b>
      <span>${fmt(r.spent)} of ${fmt(r.rule.limit)} · ${message(r)}</span></div>`).join('');
  }
  function bind(form,old) {
    if(!state.guardrails.length||!form.elements)return;
    const update=()=>{
      const {date,category,direction,amount}=form.elements;
      $('#guardrailAdvice').innerHTML=date.value.startsWith(current)&&date.value<=today&&direction.value==='1'
        ?advice(category.value,+amount.value,old):'';
    };
    form.addEventListener('input',update);
    form.addEventListener('change',update);
    update();
  }
  function banner() {
    if(!state.guardrails.length)return '';
    const flagged=assess().filter(r=>r.status!=='open').sort((a,b)=>a.left-b.left);
    if(!flagged.length)return '';
    const first=flagged[0];
    return btn('guardrailsOpen',`${ic('Budgets')}<span class="grow"><b>${first.rule.categories.join(' + ')}</b>
      <small>${message(first)}${flagged.length>1?' · '+(flagged.length-1)+' more':''}</small></span>${ic('right')}`,'','ruleBanner');
  }
  function editRule(old,example=false) {
    const data=old||{categories:example?['Dining','Social']:[],limit:example?400:'',warn:80,pause:example?'Shopping':''};
    modal(old?'Edit guardrail':'New spending guardrail',`<p>Combine one or more categories under a single monthly limit. Refunds reduce the total.</p>
      <fieldset class="ruleChoices"><legend>Count spending in</legend>${expenses.map(c=>`<label class="check"><input type="checkbox" name="use${c}" ${data.categories.includes(c)?'checked':''}>${c}</label>`).join('')}</fieldset>
      <div class="fields">${num('limit','Monthly limit (CAD)',data.limit,'min=".01" inputmode="decimal" required')}
      <label>Warn me at${select('warn',[50,75,80,90,100].map(n=>[n,n+'%']),data.warn,'Warning threshold')}</label></div>
      <label>At the limit, remind me to pause${select('pause',[['','No extra reminder'],...expenses],data.pause,'Category to pause')}</label>
      <p>Reminders appear in Fiorino. They reset each month and never block payments or change your budgets.</p>
      ${submit(old?'Save changes':'Add guardrail',old?btn('guardrailsRemove','Remove','','link bad',old.id):'')}`,
      v=>replace('guardrails',old,{id:old?.id||uid(),categories:expenses.filter(c=>v['use'+c]),limit:+v.limit,warn:+v.warn,pause:v.pause}));
  }
  function rulesView() {
    const list=assess();
    return `<section class="planBlock" id="guardrails">
      <div class="row"><h2>Spending guardrails</h2>${btn('guardrailsEdit','Add guardrail','plus','link')}</div>
      <p>${list.length?'Based on recorded spending in '+mName(current)+'. Choose a rule to edit it.':'Get a reminder before you buy and when imported spending approaches your limit.'}</p>
      ${list.map(r=>btn('guardrailsEdit',`<span class="grow"><strong>${r.rule.categories.join(' + ')}</strong>
        <small>${fmt(r.spent)} of ${fmt(r.rule.limit)} · Alert at ${r.rule.warn}%</small>
        ${bar(100*r.spent/r.rule.limit,r.status==='open'?'#32426a':'#bf6631')}
        <span class="${r.status==='open'?'good':'bad'}">${message(r)}</span>
        ${r.rule.pause&&r.status!=='limit'?`<small>Pause ${r.rule.pause} at the limit</small>`:''}</span>${ic('edit',16)}`,'','plain planItem',r.rule.id)).join('')||
        btn('guardrailsExample','<span class="grow"><b>Try a $400 Dining + Social limit</b><small>Warn at $320 and suggest pausing Shopping at $400.</small></span>'+ic('right'),'','planExample')}
      <div class="planLinks">${btn('guardrailsTest','Test a purchase','Shopping','link')}${link('Review budgets','Budgets')}</div>
    </section>`;
  }
  function ruleAction(action,id){
    const old=state.guardrails.find(x=>x.id===id);
    if(action==='guardrailsOpen')open('guardrails');
    if(action==='guardrailsEdit'||action==='guardrailsExample')editRule(old,action==='guardrailsExample');
    if(action==='guardrailsRemove'&&old)remove('guardrails',old);
    if(action==='guardrailsTest'){month=current;CheckView.act('ciTry')}
  }

  function eligible(t,f,old){
    const m=t.date.slice(0,7);
    if(!f||t.amount<=0||!expenses.includes(t.category))return false;
    if(old?.fundId===f.id&&old.date.slice(0,7)===m)return true;
    return (m<current||m>=f.due)&&m.slice(5)===f.due.slice(5);
  }
  function paymentField(t){
    if(!state.funds.length)return '';
    return `<label>Annual bill${select('fundId',[['','No fund'],...state.funds.map(f=>[f.id,f.name+' · '+mName(Forecast.fundMonth(f,current).due,true)])],t.fundId||'','Annual bill')}</label>
      <small>Link a bill paid from a fund in its due month. For past cycles this excludes the covered amount from spending estimates. Reports keep the full charge.</small>`;
  }
  function editFund(old,suggestion) {
    const plan=old&&Forecast.fundMonth(old,current);
    const due=plan?.due||suggestion?.due.slice(0,7)||add(current,11);
    const initial=plan?.opening??0;
    const cost=old?.amount??suggestion?.recent.amount??'';
    const prior=suggestion?.recent;
    const months=Array.from({length:13},(_,i)=>add(current,i)).map(m=>[m,mName(m,true)]);
    modal(old?'Edit annual fund':'New annual fund',`<p>Reserve a little each month for a recurring bill. The schedule repeats each year.</p>
      ${field('name','Bill name',old?.name||suggestion?.name.slice(0,80)||'','text','required maxlength="80" placeholder="Car insurance"')}
      <div class="fields fundFields">${num('amount','Annual cost (CAD)',cost,'min=".01" inputmode="decimal" required')}
      <label>Next due month${select('due',months,due,'Next due month')}</label></div>
      ${num('saved','Already set aside at the start of '+mName(current,true),initial,'min="0" inputmode="decimal" required')}
      <div id="fundPreview" aria-live="polite"></div>
      ${prior&&!prior.fundId?`<label class="check"><input type="checkbox" checked name="linkPrior">Exclude the ${fmt(prior.amount)} payment on ${dateLabel(prior.date)} from future spending averages. It stays in your reports.</label>`:''}
      <small>Include the due month’s contribution before paying. Exclude prior savings from opening cash and leave this cost out of regular monthly limits. No money moves.</small>
      ${submit(old?'Save changes':'Add annual fund',old?btn('fundsRemove','Remove','','link bad',old.id):'')}`,
      v=>{
        if(!validMonth(v.due)||v.due<current||v.due>add(current,12))throw Error('Choose a due month within the next year.');
        if(state.funds.some(f=>f!==old&&f.name.toLowerCase()===v.name.trim().toLowerCase()))throw Error('Use a different bill name or edit the existing fund.');
        const unchanged=old&&due===v.due&&initial===+v.saved&&old.amount===+v.amount;
        if(old&&!unchanged&&state.transactions.some(t=>t.fundId===old.id&&t.date.startsWith(current)))
          throw Error('This month’s payment is linked. Unlink it before changing the schedule or edit next month.');
        const item=unchanged?{...old,name:v.name}:{id:old?.id||uid(),name:v.name,amount:+v.amount,due:v.due,saved:+v.saved,start:startFor(v.due)};
        replace('funds',old,item,v.linkPrior&&!prior?.fundId?prior:null);
      });
    const form=dialog.querySelector('form');
    function startFor(m){return m===add(current,12)?add(current,1):current}
    function update(){
      const {amount:price,due:date,saved}=form.elements;
      const target=+price.value, opening=+saved.value, m=date.value;
      const out=$('#fundPreview');
      if(!validMonth(m)||m<current||m>add(current,12)||!amount(target)||!target||!amount(opening)||opening>target){
        out.textContent='';return;
      }
      const start=startFor(m);
      const first=plan&&m===due&&target===cost&&opening===initial&&start===current?plan:
        Forecast.fundMonth({start,due:m,amount:target,saved:opening},start);
      out.innerHTML=`<div class="ruleNote"><strong>${fmt(first.reserve)} in ${mName(start,true)}</strong>
        <span>${fmt(target-opening)} over ${Forecast.duration(start,m)} month${m===start?'':'s'} through ${mName(m,true)}. Then about ${fmt(target/12)}/mo.</span></div>`;
    }
    if(form.elements){form.addEventListener('input',update);form.addEventListener('change',update);update()}
  }
  function suggestions(){
    return BillWatch.renewals(state.transactions,today,state.billwatch).annual
      .filter(x=>!x.recent.fundId&&!state.funds.some(f=>f.name.toLowerCase()===x.name.toLowerCase()));
  }
  function fundsView(){
    const plans=state.funds.map(f=>({f,...Forecast.fundMonth(f,current)})).sort((a,b)=>a.due.localeCompare(b.due));
    const picks=suggestions();
    return `<section class="planBlock" id="funds">
      <div class="row"><h2>Annual sinking funds</h2>${btn('fundsEdit','Add fund','plus','link')}</div>
      ${plans.length?`<div class="fundTotal"><small>Set aside in ${mName(current)}</small><strong>${fmt(sum(plans,'reserve'))}</strong></div>`:
        '<p>Turn an annual bill into monthly set-asides. Fiorino recalculates your forecast and starts a new cycle after each due month.</p>'}
      ${plans.map(({f,due,reserve,opening})=>btn('fundsEdit',`<span class="grow"><strong>${esc(f.name)}</strong>
        <small>${fmt(f.amount)} due ${mName(due,true)}${due===current?' · Due this month':''}</small>
        ${bar(100*opening/f.amount,'#32426a')}<span>${fmt(opening)} planned at month start</span></span>
        <span class="planCost"><b>${fmt(reserve)}</b><small>This month</small></span>${ic('edit',16)}`,'','plain planItem',f.id)).join('')}
      ${picks.length?'<p>Possible annual bills from your records</p>':''}
      ${picks.map(x=>btn('fundsSuggest',`<span class="grow"><b>${esc(x.name)}</b><small>${esc(x.account)} · ${fmt(x.recent.amount)} expected ${dateLabel(x.due)}</small></span>${ic('plus')}`,'','planExample',x.id)).join('')}
      ${plans.length?'<p>These are planned balances. Edit a fund to correct the opening balance. When a bill posts, open the transaction and choose its fund to avoid counting it twice.</p>':''}
      <div class="planLinks">${link('Cash forecast','Forecast')}${plans.length?link('Find a payment','Transactions'):''}</div>
    </section>`;
  }
  function fundAction(action,id){
    const old=state.funds.find(x=>x.id===id);
    if(action==='fundsOpen')open('funds');
    if(action==='fundsEdit')editFund(old);
    if(action==='fundsSuggest')editFund(null,suggestions().find(x=>x.id===id));
    if(action==='fundsRemove'&&old)remove('funds',old);
  }
  function open(id){
    if(dialog.open)dialog.close();
    if(page!=='Planning')navigate('Planning');
    document.getElementById?.(id)?.scrollIntoView?.({block:'start'});
  }
  function view(){
    return `${FlowView.panel()}<div class="planGrid">${rulesView()}${fundsView()}</div>${Payday.view()}${BillWatch.view()}`;
  }
  globalThis.Guardrails={blank,validate:rules,evaluate,act:ruleAction,advice,bind,banner};
  globalThis.Funds={blank,validate:funds,eligible,paymentField,act:fundAction};
  globalThis.Planning={view,open};
})();
