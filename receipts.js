// Receipt data is part of the plan only. Never create transactions from mail.
(() => {
  'use strict';
  const day = 86400000;
  const validDate = s => typeof s === 'string' && /^(19|20|21)\d\d-\d\d-\d\d$/.test(s) &&
    Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;
  const cents = v => Number.isSafeInteger(v) && v >= 0 && v <= 100000000;
  const check = ok => { if (!ok) throw Error('Check the receipt format. Choose a Fiorino receipt file or paste an Amazon.ca order confirmation in CAD.'); };
  let period = '', limit = 30;

  // [local order date, Gmail message ID or empty, total cents, [[item, quantity, unit cents]]]
  function validate(list = []) {
    check(Array.isArray(list) && list.length <= 2000 && JSON.stringify(list).length <= 500000);
    return list.map(r => {
      check(Array.isArray(r) && r.length === 4);
      const [d, id, total, items] = r;
      check(validDate(d) && typeof id === 'string' && (!id || /^[0-9a-f]{12,24}$/.test(id)));
      check(cents(total) && total > 0 && Array.isArray(items) && items.length > 0 && items.length <= 80);
      return [d,id,total,items.map(item => {
        check(Array.isArray(item) && item.length === 3);
        const [name, qty, unit] = item;
        check(typeof name === 'string' && name.trim() && name.length <= 800);
        check(Number.isInteger(qty) && qty > 0 && qty <= 1000 && cents(unit));
        return [name.trim(),qty,unit];
      })];
    });
  }
  function read(raw) {
    check(typeof raw === 'string' && raw.length <= 1500000);
    raw = raw.replace(/^\uFEFF/, '').trim();
    const found = raw.match(/,orders=(\[[^\r\n]*\]);\s*const titles=/);
    let data;
    try { data = JSON.parse(found ? found[1] : raw); } catch { check(false); }
    if (!found) { check(data?.coveReceipts === 1); data = data.orders; }
    const rows = validate(data);
    check(rows.length);
    return rows;
  }
  function paste(raw,d) {
    check(validDate(d) && typeof raw === 'string' && raw.length <= 60000);
    const clean = raw.replace(/[\u200b-\u200f\u034f]/g,'').replace(/\r/g,'').replace(/\u00a0/g,' ');
    const rows = [];
    for (const block of clean.split(/Order\s*#\s*\d{3}-\d{7}-\d{7}/i).slice(1)) {
      const parts = block.split(/\bTotal\s*\:?\s*\$?\s*([\d,]+(?:\.\d{1,2})?)\s*CAD\b/i);
      check(parts.length >= 3);
      const body = parts[0].split(/View or edit order/i).at(-1);
      const items = [];
      const amount = v => Math.round(Number(v.replace(/,/g,''))*100);
      for (const m of body.matchAll(/([^\n]+?)\s+Quantity\s*:\s*(\d+)\s*\$?\s*([\d,]+(?:\.\d{1,2})?)\s*CAD\b/gi)) {
        items.push([m[1].trim().replace(/^[*•]\s*/,''), Number(m[2]),amount(m[3])]);
      }
      check(items.length && items.length === (body.match(/Quantity\s*:/gi)||[]).length);
      rows.push([d,'',amount(parts[1]),items]);
    }
    check(rows.length);
    return validate(rows);
  }
  // Keep two orders in one email separate. Re-importing the same batch is idempotent.
  function merge(base, incoming) {
    const result = base.slice(), seen = new Map(), have = new Map();
    const key = r => JSON.stringify(r);
    for (const r of base) have.set(key(r), (have.get(key(r))||0)+1);
    for (const r of incoming) {
      const k = key(r);
      seen.set(k,(seen.get(k)||0)+1);
      if (seen.get(k) > (have.get(k)||0)) result.push(r);
    }
    return validate(result);
  }
  const eligible = t => t.amount > 0 && !['Income','Investments','Transfers'].includes(t.category) &&
    Drivers.merchant(t.description) === 'Amazon';
  // Match over the whole plan, regardless of which month or account is visible.
  function link(charges, orders) {
    const byAmount = new Map(), unique = new Map(), count = new Map();
    for (const r of orders) {
      if (!byAmount.has(r[2])) byAmount.set(r[2],[]);
      byAmount.get(r[2]).push(r);
    }
    for (const t of charges) {
      const group = byAmount.get(Math.round(t.amount*100));
      if (!group || !eligible(t)) continue;
      const matches = group.filter(r=>Math.abs(Date.parse(t.date)-Date.parse(r[0])) <= 3*day);
      matches.forEach(r=>count.set(r,(count.get(r)||0)+1));
      if (matches.length===1) unique.set(t,matches[0]);
    }
    for (const [t,r] of unique) if (count.get(r)!==1) unique.delete(t);
    return unique;
  }
  function gmail(d,id) {
    const base='https://mail.google.com/mail/u/0/#';
    if (id) return base+'all/'+id;
    const offset=n=>new Date(Date.parse(d)+day*n).toISOString().slice(0,10).replaceAll('-','/');
    return base+'search/'+encodeURIComponent('from:amazon.ca subject:ordered after:'+offset(-4)+' before:'+offset(5));
  }
  function mailLink(d,id) {
    return '<a href="'+gmail(d,id)+'" target="_blank" rel="noopener noreferrer">'+(id?'Open confirmation':'Search nearby orders')+' in Gmail ↗</a>';
  }
  function title(r) {
    const first=r[3][0][0].split(/,\s| \| /)[0];
    return esc(first.length>53?first.slice(0,50)+'…':first)+(r[3].length>1?' + '+(r[3].length-1)+' more':'');
  }
  const hint = r => '<small class="rc-hint">'+title(r)+'</small>';
  const price = n=>money(n/100,true);
  function receipt([d,id,total,items]) {
    const rest=total-items.reduce((s,[,qty,unit])=>s+qty*unit,0);
    return '<div class="rc-paper"><small>Amazon.ca · Ordered '+dateLabel(d)+'</small>'+
      items.map(([name,qty,unit])=>'<div><span>'+esc(name)+'<small>'+qty+' × '+price(unit)+'</small></span><b>'+price(qty*unit)+'</b></div>').join('')+
      (rest?'<div>Other charges or discounts<span>'+price(rest)+'</span></div>':'')+
      '<div class="rc-total"><b>Order total</b><b>'+price(total)+'</b></div>'+mailLink(d,id)+'</div>';
  }
  function forCharge(t) {
    if (!eligible(t)) return '';
    const hit=link(state.transactions,state.receipts).get(t);
    return hit ? '<details class="rc-item" open><summary>Matched receipt</summary>'+receipt(hit)+'</details>' :
      '<div class="rc-paper">No unique match. '+mailLink(t.date,'')+'</div>';
  }
  function row(t,r,i) {
    const d=t?t.date:r[0];
    return '<details class="rc-item"><summary><span><strong>'+(r?title(r):'Amazon')+'</strong><small>'+dateLabel(d)+' · '+
      (t?(r?'Matched':'No unique match')+' · '+esc(t.account):'Order only')+'</small></span><b>'+
      (t?money(t.amount,true):price(r[2]))+'</b></summary>'+(r?receipt(r):'<div class="rc-paper">'+mailLink(d,'')+'</div>')+
      (r?btn('receiptsRemove','Remove receipt','','link',i):'')+'</details>';
  }
  function view() {
    const orders=state.receipts, tx=state.transactions.filter(eligible).sort((a,b)=>b.date.localeCompare(a.date));
    const pairs=link(tx,orders), used=new Set(pairs.values());
    const months=[...new Set([...tx.map(t=>t.date.slice(0,7)),...orders.map(r=>r[0].slice(0,7)),...(period?[period]:[])])].sort().reverse();
    const shown=tx.filter(t=>t.date.startsWith(period));
    const matched=shown.filter(t=>pairs.has(t)),other=shown.filter(t=>!pairs.has(t));
    const pending=orders.filter(r=>!used.has(r)&&r[0].startsWith(period)).sort((a,b)=>b[0].localeCompare(a[0]));
    return '<section class="rc"><div class="rc-head"><h2>Amazon.ca</h2>'+
      select('rcMonth',[['','All dates'],...months.map(m=>[m,mName(m,true)])],period,'Receipt month')+'</div>'+
      '<div class="rc-balance"><small>Matched purchases · CAD</small><strong>'+money(sum(matched),true)+'</strong><span>'+
      matched.length+' of '+shown.length+' charges matched · '+money(sum(shown),true)+' in purchases</span></div>'+
      ReceiptMail.panel()+'<div class="rc-actions">'+btn('receiptsImport','Match receipts','upload','primary')+btn('receiptsPaste','Paste confirmation','plus')+'</div>'+
      '<p>'+(orders.length?'Fiorino checks saved receipts when your transactions change.':'You can also import a file or paste a confirmation.')+
      ' Matches require one unique total within three days. Prime and refunds are excluded.</p>'+
      (matched.length?'<h3>Matched charges</h3>'+matched.slice(0,limit).map(t=>row(t,pairs.get(t),orders.indexOf(pairs.get(t)))).join(''):'')+
      (pending.length?'<h3>Orders without a matching charge</h3><p>These orders do not add to spending.</p>'+pending.slice(0,limit).map(r=>row(null,r,orders.indexOf(r))).join(''):'')+
      (other.length?'<details class="rc-other" '+(!matched.length?'open':'')+'><summary>Unmatched charges ('+other.length+')</summary>'+other.slice(0,limit).map(t=>row(t,null)).join('')+'</details>':'')+
      (Math.max(other.length,pending.length,matched.length)>limit?btn('receiptsMore','Show more','','link'):'')+
      (!shown.length&&!pending.length?'<p>No Amazon purchases for this period. Check your plan or select another month.</p>':'')+
      '<p>Gmail links open in your browser. Receipt matching never adds charges.</p></section>';
  }
  function review(rows) {
    const base=state.receipts, next=merge(base,rows);
    const delta=next.length-base.length;
    const matches=link(state.transactions,next);
    const linked=[...matches].filter(([,r])=>next.indexOf(r)>=base.length);
    const previous=link(state.transactions,base);
    const lost=[...previous.keys()].filter(t=>!matches.has(t)).length;
    modal('Review receipts','<p>'+delta+' new orders · '+(rows.length-delta)+' already saved</p><h3>'+
      linked.length+' new matches · '+money(sum(linked.map(([t])=>t)),true)+'</h3><p>Unmatched orders stay separate from spending. No transactions will be created or edited.</p>'+
      (lost?'<p>'+lost+' earlier matches will be marked ambiguous.</p>':'')+
      next.slice(base.length,base.length+8).map(r=>'<details class="rc-item"><summary><span>'+title(r)+'</span><b>'+price(r[2])+'</b></summary>'+receipt(r)+'</details>').join('')+
      (delta>8?'<p>And '+(delta-8)+' more orders</p>':'')+
      (delta?submit('Save receipts',btn('close','Cancel')):btn('close','Done')),()=>{
        if (state.receipts!==base || demo) throw Error('The plan changed. Reopen your receipt file.');
        if (!delta) return;
        period='';limit=30;state.receipts=next;save('Receipts saved');
      });
  }
  function act(a,v) {
    if (demo) return;
    if (a==='receiptsOpen') {
      period=/^\d{4}-\d\d$/.test(v)?v:'';limit=30;navigate('Receipts');
    } else if (a==='receiptsMore') { limit+=50;render(); }
    else if (a==='receiptsImport') {
      modal('Match receipts','<p>Choose your Fiorino receipt JSON or the original Cove-Receipts.html preview. Only order details are imported.</p>'+
        '<label>Receipt file<input type="file" name="file" accept=".json,.html" required></label>'+submit('Review matches'),async (v,form)=>{
          if (!v.file || v.file.size>1500000) throw Error('Choose a receipt file under 1.5 MB.');
          const text=await v.file.text();
          if (dialog.open && dialog.querySelector('form')===form && !demo) review(read(text));
        });
    } else if (a==='receiptsPaste') {
      modal('Paste confirmation','<p>Copy the order number, items, quantities, CAD prices and total from an Amazon.ca “Ordered” email. Only the date, items and prices are kept.</p>'+
        field('date','Order date',today,'date')+'<label>Order details<textarea name="body" rows="7" maxlength="60000" required placeholder="Order # …"></textarea></label>'+submit('Review matches'),v=>review(paste(v.body,v.date)));
    } else if (a==='receiptsRemove') {
      const r=state.receipts[Number(v)];
      if (!r) return;
      modal('Remove receipt?', '<p>'+title(r)+' · '+price(r[2])+'</p><p>Your charge and the original email will stay intact.</p>'+submit('Remove receipt',btn('close','Cancel')),()=>{
        ReceiptMail.remember(r);state.receipts=state.receipts.filter(x=>x!==r);save('Receipt removed');
      });
    }
  }
  globalThis.Receipts={blank:()=>[],validate,read,paste,merge,link,act,view,forCharge,hint,setMonth(v){period=v;limit=30;render()}};
})();
