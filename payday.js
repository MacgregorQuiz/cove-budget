'use strict';
// A manually confirmed cash snapshot, independent of budgets and ledger history.
(() => {
  const kinds = {bill:'Bill', debt:'Debt payment', goal:'Goal or investment', other:'Other reserve'};
  const blank = () => ({cash:null, asOf:'', next:'', buffer:0, cadence:0, commitments:[]});
  const cents = n => Math.round(n * 100);
  const dayNumber = d => Date.parse(d + 'T00:00:00Z') / 86400000;
  const dateFrom = n => new Date(n * 86400000).toISOString().slice(0, 10);
  const validDate = d => typeof d === 'string' && /^(19|20|21)\d\d-\d\d-\d\d$/.test(d)
    && Number.isInteger(dayNumber(d)) && dateFrom(dayNumber(d)) === d;
  const amount = n => Number.isFinite(n) && Math.abs(n) <= 9999999999 && cents(n) / 100 === n;

  function validate(input) {
    if (input === undefined) return blank();
    if (!input || !Array.isArray(input.commitments) || input.commitments.length > 100)
      throw Error('Use up to 100 payday commitments.');
    const {cash, asOf, next, buffer, cadence = 0} = input;
    if (cash === null && asOf === '' && next === '' && buffer === 0 && !input.commitments.length) return blank();
    if (!amount(cash) || !amount(buffer) || buffer < 0) throw Error('Check your cash and buffer. Use dollars and cents.');
    if (!validDate(asOf) || !validDate(next) || next <= asOf) throw Error('Choose a payday after your balance date.');
    if (![0, 7, 14, 28].includes(cadence)) throw Error('Check the pay frequency.');
    const commitments = input.commitments.map(item => {
      if (!item || typeof item.name !== 'string' || !item.name.trim() || item.name.trim().length > 80 ||
        typeof item.kind !== 'string' || !Object.hasOwn(kinds,item.kind) || !validDate(item.due) ||
        !amount(item.amount) || item.amount <= 0) throw Error('Give each payment a name, date and positive amount in dollars and cents.');
      if(item.monthly!==undefined&&(!Number.isInteger(item.monthly)||item.monthly<1||item.monthly>31))
        throw Error('Check the monthly payment day.');
      return {name:item.name.trim(), kind:item.kind, due:item.due, amount:item.amount,...(item.monthly?{monthly:item.monthly}:{})};
    }).sort((a,b) => a.due.localeCompare(b.due));
    return {cash, asOf, next, buffer, cadence, commitments};
  }

  function nextDue(item){
    const [y,m]=item.due.split('-').map(Number);
    return dateFrom(Date.UTC(y,m,Math.min(item.monthly,new Date(Date.UTC(y,m+1,0)).getUTCDate()))/86400000);
  }
  // Count outstanding payments through payday, including overdue items. Never
  // presume a deposit has cleared. Divide by the days BEFORE the deposit arrives.
  function calculate(settings, day) {
    if (!validDate(day)) throw Error('Check the review date.');
    const data = validate(settings);
    const {cash, asOf, next, buffer, commitments} = data;
    const status = cash === null ? 'empty' : next <= day ? 'expired' : asOf !== day ? 'stale' : 'ready';
    const due = commitments.filter(x => x.due <= next);
    for(const item of commitments.filter(x=>x.monthly)){
      for(let d=nextDue(item);d<=next;d=nextDue({...item,due:d}))due.push({...item,due:d});
    }
    due.sort((a,b)=>a.due.localeCompare(b.due));
    const later = commitments.filter(x => x.due > next);
    const reserved = due.reduce((n,x) => n + cents(x.amount),0);
    const days = next ? Math.max(0, dayNumber(next) - dayNumber(day)) : 0;
    const result = {status, asOf, next, days, cash, buffer, due, later, reserved:reserved / 100,
      available:null, daily:null, shortfall:null};
    if (status !== 'ready') return result;
    const remaining = cents(cash) - cents(buffer) - reserved;
    const available = Math.max(0, remaining);
    return {...result, available:available / 100, daily:Math.floor(available / days) / 100,
      shortfall:Math.max(0, -remaining) / 100};
  }

  function suggestedDate(settings, day) {
    const {next, cadence} = validate(settings);
    if (!next || next > day) return next;
    if (!cadence) return '';
    const cycles = Math.floor((dayNumber(day) - dayNumber(next)) / cadence) + 1;
    return dateFrom(dayNumber(next) + cycles * cadence);
  }

  function suggestions(plan, day) {
    const m = day.slice(0,7);
    const goals = Forecast.project(plan,m,1)[0].contributions
      .map((c,i) => ({name:plan.goals[i].name.slice(0,80),kind:'goal',amount:c.amount}));
    const bills = Insights.analyse(plan.transactions, Forecast.monthAdd(m,-1)).recurring
      .map(c => ({name:c.name.slice(0,80),kind:'bill',amount:c.typical}));
    const funds = (plan.funds||[]).map(f=>({name:f.name,kind:'other',amount:Forecast.fundMonth(f,m).reserve}));
    return [...goals,...funds,...bills].filter(item => item.amount > 0 && amount(item.amount)).slice(0,16);
  }

  function statusText(r) {
    if (r.status === 'empty') return 'Add your current cash, payday and unpaid commitments.';
    if (r.status === 'expired') return 'Payday reached. Check your deposit and set the next date.';
    if (r.status === 'stale') return 'Refresh your balance from '+dateLabel(r.asOf)+' to see today’s estimate.';
    const range = 'before '+dateLabel(r.next);
    return r.shortfall ? money(r.shortfall,true)+' short of planned reserves '+range
      : money(r.available,true)+' '+range+' · '+money(r.daily,true)+' per day';
  }

  function summary() {
    const r = calculate(state.payday,today);
    const action = r.status === 'ready' ? link('View plan','Planning')
      : btn('paydayEdit',r.status==='empty'?'Set up':'Refresh','calendar','link');
    return `<div class="pd-summary">
      ${badge('Income')}<span class="grow"><strong>Safe to spend until payday</strong>
      <small class="${r.shortfall?'bad':''}">${statusText(r)}</small></span>${action}</div>`;
  }

  function renderBills(list, after = false) {
    return list.map(item => `<div class="pd-line">
      <span>${esc(item.name)}<small>${kinds[item.kind]} · ${dateLabel(item.due)}${item.due<today?' · Past due':''}</small></span>
      <b>${money(item.amount,true)}</b></div>`).join('') || (after?'':'<p>No outstanding payments entered for this period.</p>');
  }

  function view() {
    const r = calculate(state.payday,today);
    const action = btn('paydayEdit', r.status==='empty'?'Set up payday':r.status==='ready'?'Update plan':'Refresh balance',
      r.status==='ready'?'edit':'calendar','primary');
    const heading = `<div class="pd-head row"><h2>Safe to spend until payday</h2>${action}</div>`;
    if (r.status !== 'ready') {
      return `<section class="pd-card">${heading}
        <div class="notice">${statusText(r)}</div>
        <small>Fiorino subtracts your buffer and unpaid commitments from the cash you confirm today. No future pay or unused credit is added.</small>
      </section>`;
    }
    const parts = [[r.reserved,'Payments'],[r.buffer,'Buffer'],[r.available,'Available']];
    const total = parts.reduce((n,p)=>n+p[0],0) || 1;
    return `<section class="pd-card">${heading}
      <div class="pd-layout">
        <div class="pd-estimate"><span>Estimated cash left before ${dateLabel(r.next)}</span>
          <b>${money(r.available,true)}</b>
          ${r.shortfall ? `<strong class="bad">${money(r.shortfall,true)} short of your commitments and buffer</strong>`
            : `<strong>${money(r.daily,true)} per day · ${r.days} day${r.days===1?'':'s'} including today</strong>`}
          <div class="pd-track" aria-hidden="true">${parts.map(([n])=>`<i style="width:${n/total*100}%"></i>`).join('')}</div>
          <div class="pd-line"><span>Cash on ${dateLabel(today)}</span><b>${money(r.cash,true)}</b></div>
          ${parts.map(([n,name])=>`<div class="pd-line pd-swatch"><span>${name}</span><b>${money(n,true)}</b></div>`).join('')}
        </div>
        <div class="pd-schedule">
          <div class="row"><strong>Payments through payday</strong>${btn('paydayNew','Add','plus','link')}</div>
          ${renderBills(r.due)}
          ${r.later.length?`<details><summary>After payday · ${r.later.length} excluded</summary>${renderBills(r.later,true)}</details>`:''}
          <small>Refresh after spending or when a payment clears. Imports never adjust this cash snapshot. Keep unpaid amounts here until you remove them and confirm your new balance.</small>
        </div>
      </div>
    </section>`;
  }

  function commitmentRow(item = {}) {
    return `<div class="pd-edit">
      ${field('name','Payment',item.name||'','text','required maxlength="80" placeholder="e.g. Rent"')}
      <label>Type<select name="kind">${options(Object.entries(kinds),item.kind||'bill')}</select></label>
      ${num('amount','Amount',item.amount??'','min=".01" required')}
      ${field('due','Due date',item.due||'','date')}
      <button type="button" class="icon bad" aria-label="Remove payment" data-pd-remove>${ic('close')}</button>
      <label class="check" style="grid-column:1/-1"><input type="checkbox" name="monthly" data-anchor="${item.monthly||''}" data-due="${item.due||''}" ${item.monthly?'checked':''}>Repeat monthly from this date</label>
    </div>`;
  }

  function edit(addRow) {
    const s = validate(state.payday), r = calculate(s,today), choices = suggestions(state,today);
    const next = suggestedDate(s,today), tomorrow = dateFrom(dayNumber(today)+1);
    modal('Plan until payday',`<p>Use current cash after pending debits. Exclude overdraft, unused credit and money already set aside. Only enter unpaid items that still need to come out of this cash.</p>
      <div class="fields">
        ${num('cash','Cash on '+dateLabel(today),r.status==='ready'?s.cash:'','required placeholder="Current available cash"')}
        ${num('buffer','Cash buffer',s.buffer)}
        ${field('next','Next payday',next,'date',`min="${tomorrow}" required`)}
        <label>Suggest the next payday${select('cadence',[[0,'Enter manually'],[7,'Every week'],[14,'Every two weeks'],[28,'Every four weeks']],s.cadence,'Pay frequency')}</label>
      </div>
      ${r.status==='expired'&&next?'<small>Suggested from your prior payday. Verify the actual deposit date.</small>':''}
      <div class="row pd-sub"><strong>Unpaid commitments</strong>${btn('paydayAdd','Add payment','plus','link')}</div>
      <small>Include rent, card payments, automatic savings and other essentials. A card payment covers its underlying purchases. Include each cost once. Payments due on payday and overdue items count until removed.</small>
      <div id="pdRows">${s.commitments.map(commitmentRow).join('')}</div>
      ${choices.length?`<details><summary>Choose from goals, annual funds and repeat bills</summary>
        <p>Includes this month’s planned reserves. Only add what you still need to set aside before payday. Check amounts and enter each due date.</p>
        <div class="pd-picks">${choices.map((item,i)=>`<button type="button" data-pd-pick="${i}">${esc(item.name)} · ${money(item.amount,true)}</button>`).join('')}</div>
      </details>`:''}
      <label class="check"><input type="checkbox" name="confirmed" required>I checked my balance, payday and unpaid payments for today.</label>
      ${submit('Save payday plan',btn('close','Cancel'))}`, (values, form)=>{
        if (!values.confirmed || !values.cash || !values.buffer) throw Error('Confirm your cash and commitments for today.');
        const commitments = [...form.querySelectorAll('.pd-edit')].map(el=>{
          const get = name=>el.querySelector('[name='+name+']').value;
          const box=el.querySelector('[name=monthly]'),due=get('due');
          const anchor=box?.dataset.due===due&&+box.dataset.anchor||Number(due.slice(-2));
          return {name:get('name'), kind:get('kind'), due, amount:+get('amount'),...(box?.checked?{monthly:anchor}:{})};
        });
        const updated = validate({cash:+values.cash, asOf:today, next:values.next, buffer:+values.buffer, cadence:+values.cadence, commitments});
        state.payday = updated;
        save('Payday plan updated');
      },true);
    const form = dialog.querySelector('form');
    const rows = form.querySelector('#pdRows');
    const append = item=>{
      if (rows.children.length>=100) { form.querySelector('.error').textContent='Use up to 100 payments.'; return; }
      rows.insertAdjacentHTML('beforeend',commitmentRow(item));
      rows.lastElementChild.querySelector(item?'[name=due]':'[name=name]').focus();
      form.querySelector('[name=confirmed]').checked=false;
    };
    form.onclick = e=>{
      const button = e.target.closest('button');
      if (!button) return;
      if (button.dataset.act==='paydayAdd') append();
      if (button.hasAttribute('data-pd-remove')) {
        button.closest('.pd-edit').remove();
        form.querySelector('[name=confirmed]').checked=false;
      }
      if (button.hasAttribute('data-pd-pick')) {
        const item = choices[+button.dataset.pdPick];
        const existing = [...rows.querySelectorAll('[name=name]')].find(el=>el.value.toLowerCase().trim()===item.name.toLowerCase());
        if (existing) {
          existing.focus();
          form.querySelector('.error').textContent='Already listed. Use Add payment for a separate instalment.';
        } else append(item);
      }
    };
    if (addRow) append();
  }

  function act(a) {
    if (a==='paydayEdit'||a==='paydayNew') edit(a==='paydayNew');
  }
  globalThis.Payday = {blank,validate,calculate,nextDue,suggestedDate,suggestions,summary,view,act};
})();
