// Each allowance is rebuilt from the ledger. Never post a rollover as income.
(() => {
  'use strict';
  const categories = new Set(['Housing', 'Social', 'Groceries', 'Dining', 'Shopping',
    'Transport', 'Travel', 'Health', 'Bills', 'Entertainment', 'Education', 'Other']);
  const blank = () => ({});
  const isMonth = m => typeof m === 'string' && /^(19|20|21)\d\d-(0[1-9]|1[0-2])$/.test(m);
  const index = m => Number(m.slice(0, 4)) * 12 + Number(m.slice(5)) - 1;
  const cents = n => Math.round(n * 100);
  const dollars = n => n / 100 || 0;
  const thisMonth = () => typeof current === 'string' ? current :
    new Date().toLocaleDateString('sv-SE', {timeZone:'America/Toronto'}).slice(0, 7);

  function validate(raw) {
    const result = blank();
    if (raw === undefined) return result;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Check the rollover settings.');
    for (const [category, rule] of Object.entries(raw)) {
      if (!categories.has(category) || !rule || !isMonth(rule.start) || !['surplus','signed'].includes(rule.mode)) {
        throw Error('Check the rollover category, first month and method.');
      }
      const cap = rule.cap ?? null;
      if (cap !== null && (!Number.isFinite(cap) || cap < .01 || cap > 9999999999)) {
        throw Error('Set a positive carry cap or leave it blank.');
      }
      result[category] = {start:rule.start, mode:rule.mode, cap:cap === null ? null : dollars(cents(cap))};
    }
    return result;
  }

  // Only a month with at least one purchase in any spending category provides
  // evidence of activity. A deposit, transfer or standalone refund is insufficient.
  function calendar(rows, target) {
    const months = new Map();
    for (const t of rows) {
      if (!categories.has(t.category) || typeof t.date !== 'string' || !Number.isFinite(t.amount)) continue;
      const m = t.date.slice(0, 7);
      if (!isMonth(m) || m >= target) continue;
      const value = cents(t.amount);
      const i = index(m);
      if (!months.has(i)) months.set(i, {month:m, seen:false, spent:{}});
      const data = months.get(i);
      if (value > 0) data.seen = true;
      data.spent[t.category] = (data.spent[t.category] || 0) + value;
    }
    return months;
  }

  function calculate(plan, target, asOf, details) {
    if (!isMonth(target) || !isMonth(asOf)) throw Error('Expected a month in YYYY-MM format.');
    const settings = plan.rolls || {};
    const months = Object.keys(settings).length && target <= asOf ? calendar(plan.transactions || [], target) : null;
    const result = {};
    const end = index(target);
    // Restart after a gap. Never invent a run of unspent budgets to fill it.
    let first = end;
    while (months?.get(first - 1)?.seen) first--;
    for (const [category, value] of Object.entries(plan.budgets)) {
      if (!categories.has(category)) continue;
      const base = Number.isFinite(value) ? Math.max(0, cents(value)) : 0;
      const rule = settings[category];
      let carry = 0;
      if (rule && base && target <= asOf && rule.start < target) {
        const start = index(rule.start);
        if (details) details[category] = {gap:first > start, steps:[]};
        for (let m = Math.max(start, first); m < end; m++) {
          const record = months.get(m);
          const spent = Math.max(record.spent[category] || 0, 0);
          const allowed = base + carry;
          const floor = rule.mode === 'signed' ? -base : 0;
          const cap = rule.cap == null ? Infinity : cents(rule.cap);
          carry = Math.max(floor, Math.min(cap, allowed - spent));
          if (details && m >= end - 12) details[category].steps.push({
            month:record.month, allowed:dollars(allowed), spent:dollars(spent), carry:dollars(carry)
          });
        }
      }
      result[category] = {base:dollars(base), carry:dollars(carry), limit:dollars(base + carry)};
    }
    return result;
  }

  function forMonth(plan, target, asOf = thisMonth()) {
    return calculate(plan, target, asOf);
  }

  function audit(category, info, summary) {
    const cfg = state.rolls[category];
    let explanation = '';
    if (!summary.base) explanation = 'Paused while the monthly budget is unset.';
    else if (month > current) explanation = 'Future months show only the base budget until the previous month closes.';
    else if (month <= cfg.start) explanation = 'The first rollover can appear in ' + mName(add(cfg.start, 1)) + '.';
    else if (info?.gap) explanation = 'A month without purchases interrupted the calculation. Only later consecutive months count.';
    const rows = info?.steps || [];
    return `<details class="rollAudit">
      <summary>${esc(category)} · How it was calculated</summary>
      ${explanation ? `<p>${explanation}</p>` : ''}
      ${rows.length ? `<div class="scroll"><table><thead><tr><th>Month</th><th>Available</th><th>Spent</th><th>To next month</th></tr></thead>
      <tbody>${rows.map(r=>`<tr><td>${mName(r.month,true)}</td><td>${money(r.allowed,true)}</td><td>${money(r.spent,true)}</td><td>${delta(r.carry,true)}</td></tr>`).join('')}</tbody></table></div>
      <small>Up to 12 recent months shown. Available includes the prior rollover.</small>` : ''}
    </details>`;
  }

  function view() {
    const settings = state.rolls || {};
    const list = Object.keys(settings);
    const open = expenses.filter(k => state.budgets[k] > 0 && !settings[k]);
    const auditData = {};
    const limits = calculate(state, month, current, auditData);
    const action = open.length ? btn('rollsAdd', 'Add rollover', 'plus') :
      !list.length ? btn('budgets','Set a budget','edit') : '';
    return `<section class="section rolls" id="rolls">
      <div class="row"><h2>Monthly rollovers</h2>${action}</div>
      <p>Keep unused budget for a later month or let an overage reduce your next limit. Each category starts with rollovers off.</p>
      ${list.map(k=>{
        const r = settings[k], x = limits[k];
        return `<div class="rollItem">
          <div class="rollTitle">
            ${badge(k)}<span class="grow"><strong>${esc(k)}</strong><small>${r.mode === 'signed'?'Unused & overspent':'Unused only'} · From ${mName(r.start,true)}${r.cap == null ? '' : ' · '+money(r.cap,true)+' cap'}</small></span>
            ${btn('rollsEdit','Edit','edit','link',k)}
          </div>
          <div class="rollValues">
            <span><small>Base</small>${money(x.base,true)}</span>
            <span><small>Carried in</small><b class="${x.carry < 0?'bad':x.carry > 0?'good':''}">${delta(x.carry,true)}</b></span>
            <span><small>${mName(month,true)} limit</small>${money(x.limit,true)}</span>
          </div>
          ${audit(k,auditData[k],x)}
        </div>`;
      }).join('')}
      ${list.length ? `<small class="rollNote">Current base limits apply to all months. Changing them or editing transactions recalculates the history. Months with no recorded purchases reset the rollover. Partial records can overstate the amount available. These adjustments affect spending limits only. Your cash forecast still uses the base budget.</small>` : ''}
    </section>`;
  }

  function form(category) {
    const settings = state.rolls || {};
    const existing = settings[category];
    const options = expenses.filter(k=>state.budgets[k]>0 && !settings[k]);
    if (!existing && !options.length) return;
    const first = existing?.start || (month < current ? month : current);
    modal(existing ? 'Edit '+category+' rollover' : 'Add a rollover', `
      ${existing ? '' : `<label>Category${select('rollCategory',options,options[0],'Rollover category')}</label>`}
      <label>Carry forward${select('rollMode',[['surplus','Unused amounts only'],['signed','Unused amounts and overspending']],existing?.mode || 'surplus','Carry forward')}</label>
      <div class="fields">
      ${field('start','First month to count',first,'month','min="1900-01" max="2199-12" required')}
      ${num('cap','Positive cap (optional)',existing?.cap ?? '', 'min="0.01" placeholder="No cap"')}
      </div>
      <p>The first selected month starts at the base limit. After it closes, the unused amount carries into the following month. To reset the balance, change the first month.</p>
      <p>The cap limits total positive carry. If you include overspending, the next limit can fall to zero. Any further deficit expires. Refunds reduce spending down to zero.</p>
      ${submit('Save rollover',existing ? btn('rollsRemove','Turn off','','link bad',category) : '')}`,
      input=>{
        const key = existing ? category : input.rollCategory;
        if (!existing && !options.includes(key)) throw Error('Choose a budgeted category.');
        const rule = {start:input.start,mode:input.rollMode,cap:input.cap === '' ? null : Number(input.cap)};
        state.rolls = validate({...settings,[key]:rule});
        save('Monthly rollover saved');
      });
  }

  function act(action, value) {
    if (action === 'rollsAdd') return form('');
    if (!categories.has(value) || !state.rolls?.[value]) return;
    if (action === 'rollsEdit') return form(value);
    if (action === 'rollsRemove') modal('Turn off '+value+' rollover?', `<p>${value} will use its base limit in every month. Your transactions and base budget stay unchanged.</p>
       ${submit('Turn off',btn('rollsEdit','Back','','link',value))}`,()=>{
        delete state.rolls[value];
        save('Rollover turned off');
      });
  }

  globalThis.Rolls = {blank,validate,forMonth,view,act};
})();
