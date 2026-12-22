(() => {
  'use strict';
  const format = n => money(n,true);
  const signed = n => delta(n,true);
  const cover = (m = month, a = '') => Checkin.coverage(state.transactions,m,today,a);
  const model = () => Freeze.forMonth(state,month,today)||Checkin.budget(state.transactions,Rolls.forMonth(state,month,current),month,today);
  const label = x => x.status==='paused'?'No spend':x.status === 'at' ? 'At the limit' : x.status === 'unset' ? 'No limit'
    : format(Math.abs(x.left)) + (x.left < 0 ? ' over' : ' left');
  const short = (a,n) => n === 1 ? a : a + 's';

  function note(c, m = month) {
    if (m > current) return 'Future month. Spending has not been recorded yet.';
    if (!c.last) return 'No expenses recorded for this selection.';
    const range = m === current ? `Last recorded expense or credit · ${dateLabel(c.last)}` : mName(m);
    const breadth = c.total > 1 ? ` · ${c.active} of ${c.total} accounts with spending activity` : '';
    return range + breadth + (c.partial ? '. Activity may be missing.' : '.');
  }
  function reportNote() {
    const c = cover(month,account);
    if (month !== current && !c.partial) return '';
    return `<div class="ciNote"><small>${note(c)} ${month===current && c.last ?
      wholeMonths ? 'Earlier months use all days.' : 'Comparisons use days 1–'+c.day+'.' : ''}</small>
      ${btn('coverage','Check coverage','info','link')}</div>`;
  }
  function tile(action,icon,title,detail,cls) {
    return btn(action,`<span class="ciIcon">${ic(icon,19)}</span><span class="grow"><strong>${title}</strong><small>${detail}</small></span>${ic('right',15)}`,'','plain ciTile '+cls);
  }
  function strip() {
    if (hidden || month > current) return '';
    const b=model(), first=b.watch[0], small=Checkin.little(state.transactions,month,today);
    const extra=b.watch.length-1;
    const status=first ? `${b.row?Freeze.name(first.name):first.name} · ${label(first)}${extra>0?' + '+extra+' more':''}` :
      b.unbudgeted.length ? b.unbudgeted.length+' without limits' : b.left===null ? 'Set category limits' : 'View category balances';
    return `<div class="ciStrip" role="group" aria-label="Spending check-in">
      ${tile('ciWatch','Budgets','Budget watch',status,first?'ciWarm':'')}
      ${tile('ciLittle','Shopping','Small purchases',small.rows.length?`${format(small.total)} · ${small.rows.length} under $20`:'Explore by amount','ciSand')}
      ${month===current?tile('ciTry','plus','Test a purchase','Check your budget before buying','ciMint'):
        tile('ciNow','calendar','Back to this month',mName(current),'ciMint')}
    </div>`;
  }
  function watch() {
    const b=model();
    const items=b.items.filter(x=>x.limit!==null || x.spent!==0);
    const usage=x=>x.limit>0&&x.spent>=0?Math.floor(100*x.spent/x.limit)+'% used':x.spent<0?'Net credits':'';
    modal('Budget watch',`<p>${note(cover())} Alerts start at 80% of a category limit. Select a category for the purchases behind it.</p>
      <div class="ciWatch">${items.map(x=>{
        const flag=['over','at','near'].includes(x.status);
        const width=x.limit ? x.spent*100/x.limit : x.limit===0?100:0;
        const shared=b.row&&x.name==='Other';
        return btn(shared?'nav':'detail',`${badge(x.name)}<span class="grow"><strong>${b.row?Freeze.name(x.name):x.name}</strong>
          <small>${format(x.spent)}${x.limit!==null?' of '+format(x.limit):''}</small>
          ${x.limit!==null?bar(width,flag?'#af633b':'#86725f'):''}</span>
          <span class="ciValue ${flag?'ciWarn':''}"><b>${label(x)}</b><small>${usage(x)}</small></span>${ic('right',15)}`,'','plain',shared?'Budgets':x.name)
      }).join('')||empty('Set a monthly limit to start tracking a category.')}</div>
      <div class="actions">${btn('guardrailsOpen','Spending guardrails','Budgets','link')}${link('Review budgets','Budgets')}${month===current?btn('ciTry','Test a purchase','plus','primary'):''}</div>`);
  }
  function smallView(under=20) {
    const r=Checkin.little(state.transactions,month,today,under), c=cover();
    const compared=r.count&&c.last;
    const difference=r.change===0?'In line with':format(Math.abs(r.change))+(r.change>0?' above':' below');
    const mean=compared?`${difference} the ${format(r.average)} average for ${r.count} prior ${short('month',r.count)}${month===current?' through day '+r.day:''}.`:'';
    modal('Small purchases',`<div class="ciTools"><div class="rangeCaps" role="group" aria-label="Purchase size">
      ${[10,20,50].map(n=>`<button type="button" data-act="ciLittle" data-val="${n}" aria-pressed="${n===under}">Under $${n}</button>`).join('')}
      </div></div>
      <div class="ciSum"><b>${format(r.total)}</b><span>${r.rows.length} ${short('purchase',r.rows.length)}</span></div>
      <small>${mean} ${note(c)}</small>
      <p>Before refunds. Excludes housing, bills and identified financial fees. Open a merchant to check the original charges.</p>
      <div class="ciSmall">${r.merchants.map(g=>`<details><summary><span class="grow"><strong>${esc(g.name)}</strong>
        <small>${g.rows.length} ${short('purchase',g.rows.length)}</small>${bar(g.total*100/r.total,'#948060')}</span>
        <b>${format(g.total)}</b>${ic('chev',16)}</summary>${table(g.rows)}</details>`).join('')||empty('No recorded purchases under this amount.')}</div>`,null,true);
    dialog.querySelector('.ciTools [aria-pressed=true]')?.focus?.({preventScroll:true});
  }

  function tryPurchase() {
    if (month!==current) return;
    const b=model(), payday=Payday.calculate(state.payday,today);
    const show=x=>x==null?'No limit':format(Math.abs(x))+(x<0?' over':' left');
    const line=(title,before,after)=>`<div><span>${title}<small>${before}</small></span><b class="${after<0?'ciWarn':''}">${show(after)}</b></div>`;
    modal('Test a purchase',`<p>${note(cover())} Try a price including tax and tip. This will not add a transaction.</p>
      <div class="ciInputs"><label>Category${select('ciCategory',expenses,'Shopping','Category')}</label>
      <label>Amount (CAD)<input type="number" step="0.01" min="0.01" max="9999999999" inputmode="decimal" id="ciPrice" placeholder="0.00" autocomplete="off"></label></div>
      <div class="ciQuick" role="group" aria-label="Example prices">${[25,50,100,250].map(v=>btn('ciPrice','$'+v,'','',v)).join('')}</div>
      <div id="ciResult" aria-live="polite"></div>
      ${payday.status==='ready' ? '<p>Cash assumes you pay now from today’s confirmed balance, after commitments and your buffer.</p>' :
        `<p>Budget room can include money needed for bills. Confirm today’s balance, commitments and next payday for a separate cash check.</p>${link('Set up payday','Planning')}`}`);
    const price=$('#ciPrice'), cat=$('#ciCategory'), out=$('#ciResult');
    price.value='';
    cat.value='Shopping';
    const update=()=>{
      const item=b.row?b.item(cat.value):b.items.find(x=>x.name===cat.value);
      const title=b.row?Freeze.name(item.name):item.name;
      const r=Checkin.purchase(b,payday,item.name,Number(price.value));
      if (!r) {
        out.innerHTML=price.value || price.validity?.badInput ? '<p>Enter a positive amount with up to two decimal places.</p>' :
          `<div class="ciTest"><strong>Before this purchase</strong>${line(title,'Category budget',item.left)}${line(mName(month),'Total budget',b.left)}</div>`;
        return;
      }
      const cash=x=>format(Math.abs(x))+(x<0?' short':' available');
      const flags=[r.category<0?'category limit':'',r.month<0?'monthly budget':'',r.remaining<0?'payday cash':''].filter(Boolean);
      const message=flags.length?'Over '+new Intl.ListFormat('en-CA').format(flags):'After this purchase';
      out.innerHTML=`<div class="ciTest"><strong class="${flags.length?'ciWarn':''}">${message}</strong>
        ${line(title,'Now · '+show(item.left),r.category)}
        ${line(mName(month),'Now · '+show(b.left),r.month)}
        ${r.cash===null?'':`<div><span>Cash until ${dateLabel(payday.next)}<small>Now · ${cash(r.cash)}</small></span><b class="${r.remaining<0?'ciWarn':''}">${cash(r.remaining)}</b></div>
          ${r.daily===null?'':`<small>${format(r.daily)} per day for ${payday.days} ${short('day',payday.days)} before payday.</small>`}`}
      </div>${Guardrails.advice(cat.value,Number(price.value))}${FlowView.purchase(Number(price.value))}${Path.perspective(Number(price.value))}
        <div class="actions">${btn('habitsWait','Sleep on it','Habits','pill',price.value)}</div>`;
    };
    price.oninput=cat.onchange=update;
    update();
    price.focus?.();
  }

  function bridge(d) {
    const n=d.months.length;
    const s=Shifts.split(d.rows,d.priorRows,n);
    const rows=[
      ['Purchase count',s.count,s.avgCount,s.frequencyEffect],
      ['Average purchase',s.ticket,s.avgTicket,s.ticketEffect],
      ['Refunds',s.refunds,s.avgRefunds,s.refundEffect]
    ];
    const peak=Math.max(.01,...rows.map(x=>Math.abs(x[3])));
    const meter=(v,i)=>v==null?'—':i===0?Number(v.toFixed(2)):format(v);
    const biggest=rows.slice().sort((a,b)=>Math.abs(b[3])-Math.abs(a[3]))[0];
    const reasons=['More purchases','Larger purchases','Fewer refunds'];
    const reductions=['Fewer purchases','Smaller purchases','More refunds'];
    const driver=(biggest[3]>0?reasons:reductions)[rows.indexOf(biggest)];
    const cause=biggest[3]?`${driver} ${biggest[3]>0?'raised':'lowered'} recorded spending by ${format(Math.abs(biggest[3]))}.`:'';
    return `<section class="ciBridge"><div class="row"><h2>What changed?</h2>${n?`<strong>${signed(s.change)}</strong>`:''}</div>
      <p>${n?cause||'No change in recorded spending.':'No previous period to compare.'}</p>
      ${rows.map(([title,v,avg,effect],i)=>`<div class="ciFactor">
        <div class="row"><span><strong>${title}</strong><small>${meter(v,i)}${n?' vs. '+meter(avg,i)+' previously':''}</small></span>
        ${n?`<b class="${effect>0?'ciWarn':effect<0?'ciLess':''}">${signed(effect)}</b>`:''}</div>
        ${n?`<div class="ciAxis"><i style="width:${Math.abs(effect)*50/peak}%;${effect<0?'right:50%;background:#394665':'left:50%;background:#ae613a'}"></i></div>`:''}
      </div>`).join('')}
      <details><summary>How the amounts add up</summary><p>First we value the change in purchase count at the earlier average price. Then we apply the change in price to this month’s purchases. When only one period has purchases, the full change goes to count. Fewer refunds raise net spending. Rounding is balanced to the cent.</p></details></section>`;
  }
  function act(a,v) {
    if (a==='ciWatch') watch();
    if (a==='ciLittle') smallView([10,20,50].includes(+v)?+v:20);
    if (a==='ciTry') tryPurchase();
    if (a==='ciPrice' && dialog.open && $('#ciPrice')) {
      $('#ciPrice').value=v;
      $('#ciPrice').oninput();
    }
    if (a==='ciNow') goMonth(current);
  }
  globalThis.CheckView={cover,note,reportNote,strip,bridge,act};
})();
