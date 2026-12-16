// Browser-only bank export reader. Internal amounts are positive for purchases.
(() => {
  'use strict';

  const clean = value => String(value ?? '').replace(/[\u0000-\u001f\s]+/g, ' ').trim();
  const norm = value => clean(value).normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const rules = [
    ['Investments', /\b(?:tfsa|rrsp|fhsa|resp|investments?|direct investing|questrade|td waterhouse|interactive brokers|wealthsimple invest|ws invest)\b/],
    ['Transfers', /\b(?:e ?transfers?|e ?tf|e ?trsfr|interac (?:sent|received|transfer|email)|send money|tfr|xfer|trsf|transfer (?:from|to|between)|internal transfer|transfert|credit card payment|card pmt|payment (?:received|thank|merci|from|recu)|pymt thank|thank you payment|pa(i)?ement recu|(?:amex|visa|mastercard|mc) (?:payment|pymt|pmt|epay|e payment)|(?:payment|pymt|pmt) (?:to )?(?:amex|visa|mastercard)|amex bank|american express (?:bank|ca|canada)|(?:pre authorized|automatic|autopay|online) payment thank)\b|^(?:(?:td|cibc|rbc|bmo|scotia) )?(?:visa|mastercard|amex|american express|autopay|payment|transfer)(?: [\d ]+)?$/],
    ['Transfers', /\b(?:online banking transfer|bill payment (?:to )?(?:td )?(?:amex|american express|visa|mastercard)|(?:credit card|visa|mastercard|amex) (?:balance )?(?:payment|pmt|pymt)|payment (?:received|thank you)|pmt received|paiement merci)\b/],
    ['Bills', /\b(?:uberonemem\w*|uber one(?: pass)?|uberdirectca pass|lime prime|pc express pass|(?:amazon|amzn) prime|retail interest|purchase interest|cash advance interest)\b/],
    ['Dining', /\bsnack bar\b/],
    ['Transport', /\b(?:gas bar|gas station|costco gas|fuel centre)\b/],
    ['Groceries', /\b(?:grocer(?:y|ies)?|loblaws?|no ?frills|food basics|longos?|metro|sobeys|whole foods|freshco|fortinos|farm boy|real canadian|superstore|voila|iga|provigo|maxi|costco wholesale|instacart|independent grocer|t t supermarket|supermarket|marche|val[u]? mart|zehrs)\b/],
    ['Dining', /\b(?:uber eats|ubereats|doordash|door dash|skipthedishes|skip the dishes|restaurant|cafe|coffee|espresso|starbucks|tim ?hortons?|mcdonald ?s|chipotle|subway|pizza|burger|sushi|juice bar|salad bar|diner|bistro|bakery|boulangerie|kitchen|tacos?|popeyes|wendy s|shawarma|aloette|freshii|osmow s|a w)\b/],
    ['Travel', /\b(?:air canada|air transat|air france|airbnb|air bnb|westjet|porter air(?:lines)?|flair air(?:lines)?|airways|airlines?|klm|ryanair|easyjet|booking com|expedia|hotels?|resort|hostel|marriott|hilton|hyatt|vrbo|vacations?|travel|via rail|trenitalia|eurostar|hertz|avis rent)\b/],
    ['Transport', /\b(?:presto|metrolinx|ttc|go transit|stm|uber|lyft|taxi|transit|parking|green p|parkmobile|esso|petro canada|shell|pioneer gas|canadian tire gas|fuel|ultramar|407 etr|gas station|bike share|communauto|zipcar|autopartage)\b/],
    ['Housing', /\b(?:rent|loyer|mortgage|condo fees?|property tax|property management|landlord|chexy|residential)\b/],
    ['Health', /\b(?:shoppers drug|pharma\w*|drug mart|rexall|jean coutu|gym|medical|health|dental|dentist|clinic|doctor|optical|fitness|goodlife|ymca|physio\w*|massage|wellness)\b/],
    ['Entertainment', /\b(?:netflix|spotify|crave|disney|prime video|youtube|cinema|cineplex|ticketmaster|tickets?|concert|theatre|theater|playstation|steam games|xbox|golf)\b/],
    ['Bills', /\b(?:hydro|enbridge|utility|utilities|insurance|assurance|rogers|bell canada|bell mobility|telus|fido|koodo|freedom mobile|public mobile|videotron|internet|mobile bill|electricity|monthly fee|annual fee|membership fee|service charge|interest charge|late fee|overdraft|apple com bill|icloud|chatgpt|openai)\b/],
    ['Shopping', /\b(?:amazon|amzn|walmart|wal mart|costco|ikea|best buy|canadian tire|home depot|indigo|winners|marshall s|homesense|apple store|apparel|clothing|zara|lululemon|uniqlo|the bay|sport chek|nike|adidas|sephora|dollarama|ebay|etsy|shopify|shop pay)\b/],
    ['Social', /\b(?:lcbo|the beer store|saq|wine rack|beer hall|nightclub|brewery|pub|cocktails?|tavern|wine bar|bar and grill)\b/],
    ['Dining', /\bgrill\b/]
  ];
  function categorize(description, amount) {
    const key = norm(description);
    if (amount < 0 && /\b(?:payroll|salary|pay ?cheque|paycheck|pay deposit|direct deposit|pay dep|bonus|wages|paie|salaire|interest paid to you|interest earned|dividends?|payroll deposit|gst hst|canada fed|income tax refund)\b/.test(key)) return 'Income';
    return rules.find(([, pattern]) => pattern.test(key))?.[0] || 'Other';
  }

  // Never put source reference numbers into the plan or the preview.
  const metadata = new WeakMap();
  async function prepare(rows) {
    for (let offset = 0; offset < rows.length; offset += 128) {
      await Promise.all(rows.slice(offset, offset + 128).map(async row => {
        const details = metadata.get(row);
        if (!details) return;
        metadata.delete(row);
        const { reference, source, postedDate } = details;
        if (postedDate && postedDate !== row.date) row.postedDate = postedDate;
        if (!reference || /^(?:0+|n\/?a|none|null|-+)$/i.test(reference) || !globalThis.crypto?.subtle) return;
        const bytes = new TextEncoder().encode('cove-import-v1|' + source + '|' + reference);
        const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
        row.statementRef = source + ':' + Array.from(hash, b => b.toString(16).padStart(2, '0')).join('');
      }));
    }
    return rows;
  }

  // Only compare plausible aliases. Never confuse different card numbers, products
  // or institutions just because their purchases share a merchant and price.
  function alias(account) {
    return account.replace(/\bamerican express\b/g, 'amex').replace(/\bmaster card\b/g, 'mastercard')
      .replace(/\btoronto dominion\b/g, 'td').replace(/\b(?:credit card|card)\b/g, ' ')
      .replace(/\s+/g, ' ').trim() || account;
  }
  const rowKey = row => {
    const account = norm(row.account);
    const ref = /^(?:ofx|csv):[a-f0-9]{64}$/.test(row.statementRef) ? row.statementRef : '';
    const merchant = globalThis.Drivers?.merchant?.(row.description) || row.description;
    const date = row.date, posted = row.postedDate || date;
    const description = norm(row.description), cents = Math.round(row.amount * 100);
    return { row, account, alias: alias(account), date, posted, description, sourceLabel: norm(row.sourceLabel), cents, merchant: norm(merchant), ref };
  };

  // Reserve reliable matches first so a nearby date cannot claim the wrong row.
  // Only consume a saved row once per incoming file. A repeat without a stable
  // reference may be two legitimate purchases, even on one card on the same day.
  function matchRows(rows, existingRows = [], checkLegacy = false) {
    const refs = new Map(), dates = new Map(), seen = new Map(), used = new Set();
    // A charge and its reversing credit may share an order reference. Keep both.
    const refKey = key => JSON.stringify([key.alias, key.ref, Math.sign(key.cents)]);
    const dateKey = (k, d) => JSON.stringify([k.alias, d, k.cents]);
    const incoming = rows.map(rowKey);
    const matches = rows.map(() => ({ kind: 'new', reason: '', match: null }));
    for (const row of existingRows) {
      const k = rowKey(row);
      if (k.ref) refs.set(refKey(k), k);
      for (const date of new Set([k.date, k.posted])) {
        const key = dateKey(k, date);
        if (!dates.has(key)) dates.set(key, []);
        dates.get(key).push(k);
      }
    }
    function record(i, saved, kind, reason) {
      matches[i] = { kind, reason, match: saved.row };
      used.add(saved);
    }
    incoming.forEach((k, i) => {
      if (!k.ref) return;
      const id = refKey(k), previous = seen.get(id), saved = previous || refs.get(id);
      seen.set(id, k);
      if (!saved) return;
      const same = saved.account === k.account && saved.date === k.date &&
        saved.description === k.description && saved.cents === k.cents;
      record(i, saved, same ? 'exact' : 'review', same
        ? (previous ? 'Repeated bank reference in this file' : 'Same bank reference and charge')
        : 'Matching bank reference with changed details. Verify before including');
    });
    const compatible = (a, b) => !used.has(b) && !(
      a.ref && b.ref && a.ref.slice(0, 4) === b.ref.slice(0, 4) && a.ref !== b.ref
    );
    incoming.forEach((k, i) => {
      if (matches[i].match) return;
      const saved = dates.get(dateKey(k, k.date))?.find(b => compatible(k, b) &&
        k.date === b.date && k.account === b.account && k.description === b.description);
      if (saved) record(i, saved, 'exact', 'Same account, date, amount and description');
    });
    incoming.forEach((k, i) => {
      if (matches[i].match) return;
      for (const d of new Set([k.date, k.posted])) {
        const saved = dates.get(dateKey(k, d))?.find(b => compatible(k, b) &&
          (k.description === b.description || k.description === b.sourceLabel || (k.merchant && k.merchant === b.merchant)));
        if (!saved) continue;
        const reason = saved.account !== k.account ? 'Similar account nickname' :
          saved.date !== k.date ? 'Posting date overlaps transaction date' : 'Similar merchant description';
        record(i, saved, 'review', reason + ' · compare with ' + clean(saved.row.account) + ' on ' + saved.date);
        break;
      }
    });
    // Earlier plan files shortened statement labels before import. A changed
    // description on its own cannot prove that a settled charge is new.
    incoming.forEach((k, i) => {
      if (matches[i].match) return;
      for (const d of new Set([k.date, k.posted])) {
        const saved = dates.get(dateKey(k, d))?.find(b => compatible(k, b) &&
          k.account === b.account && (b.row.priorCategory ||
          (checkLegacy && !b.row.imported && !b.row.confirmed)));
        if (!saved) continue;
        record(i, saved, 'review', 'Same account, date and amount in an earlier plan. Check the different label');
        break;
      }
    });
    return matches;
  }
  function flagDuplicates(rows, existingRows = []) {
    return matchRows(rows, existingRows).map(m => m.kind === 'exact');
  }

  // Keep calendar dates unchanged by time zones. Reject overflow instead of rolling into next month.
  function iso(y, m, d) {
    const shortYear = String(y).length === 2;
    y = Number(y); m = Number(m); d = Number(d);
    if (shortYear) y += y >= 70 ? 1900 : 2000;
    if (y < 1900 || y > 2199 || m < 1 || m > 12 || d < 1 || d > new Date(Date.UTC(y, m, 0)).getUTCDate()) return null;
    return [y, String(m).padStart(2, '0'), String(d).padStart(2, '0')].join('-');
  }
  const shortDate = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})$/;
  const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const dayPart = raw => clean(raw).replace(/[ T]\d{1,2}:\d{2}.*$/, '');
  function asDate(raw, order) {
    const s = dayPart(raw);
    let m = s.match(/^(\d{4})[./-](\d{1,2})[./-](\d{1,2})$/) || s.match(/^((?:19|20|21)\d\d)(\d\d)(\d\d)$/);
    if (m) return iso(m[1], m[2], m[3]);
    m = s.match(shortDate);
    if (m) {
      if (order === 'YMD') return m[3].length === 2 ? iso(m[1], m[2], m[3]) : null;
      return order === 'DMY' ? iso(m[3], m[2], m[1]) : iso(m[3], m[1], m[2]);
    }
    m = s.match(/^(\d{1,2})[ -]([a-z]{3,9})[ ,.-]+(\d{2}|\d{4})$/i) || s.match(/^([a-z]{3,9})[ .-]+(\d{1,2})[ ,.-]+(\d{2}|\d{4})$/i);
    if (!m) return null;
    if (isNaN(Number(m[1]))) [m[1], m[2]] = [m[2], m[1]];
    return iso(m[3], months.indexOf(m[2].slice(0, 3).toLowerCase()) + 1, m[1]);
  }

  function money(raw, decimalComma) {
    let s = clean(raw).toUpperCase().replace(/\u2212/g, '-');
    if (!s || s === '-') return 0;
    let sign = 1;
    if (/^\(.*\)$/.test(s)) { sign = -1; s = s.slice(1, -1); }
    if (/-$/.test(s)) { sign = -1; s = s.slice(0, -1); }
    s = s.replace(/CAD|CA\$|C\$|\$| /g, '');
    if (decimalComma && /,\d{1,2}$/.test(s)) {
      if (!/^[+-]?(?:\d{1,3}(?:\.\d{3})+|\d+),\d{1,2}$/.test(s)) return NaN;
      s = s.replace(/\./g, '').replace(',', '.');
    }
    if (!/^[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?|\.\d{1,2})$/.test(s)) return NaN;
    const cents = Math.round(Number(s.replace(/,/g, '')) * 100);
    return Number.isSafeInteger(cents) ? sign * cents / 100 : NaN;
  }

  // Delimiters, quotes and newlines inside a quoted field are data.
  function records(text, sep) {
    const all = [];
    let row = [], field = '', quoted = false, afterQuote = false, invalid = false;
    for (let i = 0; i <= text.length; i++) {
      const ch = text[i];
      if (quoted && ch != null) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else { quoted = false; afterQuote = true; }
        } else field += ch;
      } else if (ch === '"' && !field.trim() && !afterQuote) {
        field = ''; quoted = true;
      } else if (ch === sep || ch === '\n' || ch === '\r' || ch == null) {
        row.push(clean(field)); field = ''; afterQuote = false;
        if (ch !== sep) {
          if (row.some(Boolean)) all.push({ fields: row, invalid: invalid || quoted });
          if (ch === '\r' && text[i + 1] === '\n') i++;
          row = []; invalid = false;
        }
      } else {
        if (afterQuote && !/\s/.test(ch)) invalid = true;
        field += ch;
      }
    }
    return all;
  }

  function columns(fields) {
    const names = fields.map(f => norm(f).replace(/\s+(?:cad|canadian dollars?|mm dd yyyy|dd mm yyyy|yyyy mm dd)$/, ''));
    const find = (...variants) => {
      for (const name of variants) if (names.includes(name)) return names.indexOf(name);
      return -1;
    };
    const date = find('transaction date', 'date', 'trans date', 'date of transaction', 'date de transaction', 'date posted', 'posted date', 'posting date', 'date processed', 'processed date', 'posted');
    const posted = find('date posted', 'posted date', 'posting date', 'date processed', 'processed date', 'posted');
    const reference = find('fitid', 'transaction id', 'transaction identifier', 'reference', 'reference number', 'transaction reference');
    const accountId = find('account number', 'card number', 'account ending', 'account no', 'card ending', 'account');
    const status = find('status', 'posting status', 'transaction status');
    const hintedOrder = { 'mm dd yyyy': 'MDY', 'dd mm yyyy': 'DMY', 'yyyy mm dd': 'YMD' }[
      norm(fields[date]).match(/(?:mm dd yyyy|dd mm yyyy|yyyy mm dd)$/)?.[0]
    ];
    const desc = find('description', 'transaction description', 'description 1', 'merchant', 'merchant name', 'payee', 'appears on your statement as', 'details', 'name', 'memo', 'libelle');
    const amount = find('amount', 'transaction amount', 'net amount', 'value', 'montant', 'amount in cad', 'canadian dollar amount', 'billed amount');
    const debit = find('debit', 'debits', 'debit amount', 'withdrawal', 'withdrawals', 'withdrawal amount', 'money out', 'charge', 'charges', 'outflow', 'retrait', 'retraits');
    const credit = find('credit', 'credits', 'credit amount', 'deposit', 'deposits', 'deposit amount', 'money in', 'payments', 'inflow', 'depot', 'depots');
    const currency = find('currency', 'currency code', 'billed currency', 'devise');
    const type = find('debit credit', 'credit debit', 'transaction type', 'type', 'dr cr');
    const amex = names.some(n => /^(?:appears on your statement as|card member|date processed|extended details|foreign spend amount|account ending)$/.test(n));
    return date >= 0 && desc >= 0 && (amount >= 0 || (debit >= 0 && credit >= 0))
      ? { date, desc, amount, debit, credit, currency, type, amex, posted, reference, accountId, status, hintedOrder, size: fields.length } : null;
  }
  const unescapeText = s => clean(s).replace(/&(amp|lt|gt|apos|quot|#\d{1,7}|#x[0-9a-f]{1,6});/gi, (entity, key) => {
    if (key[0] !== '#') return ({ amp: '&', lt: '<', gt: '>', apos: "'", quot: '"' })[key.toLowerCase()];
    const n = key[1].toLowerCase() === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1));
    return n && n <= 0x10ffff ? String.fromCodePoint(n) : entity;
  });

  function parse(input, options = {}) {
    const rows = [], warnings = [], issues = new Map();
    const result = { rows, warnings, skipped: 0 };
    const account = clean(options.account) || 'Imported';
    const format = options.format || 'auto';
    const stop = message => { warnings.push(message); return result; };
    function reject(reason, index) {
      result.skipped++;
      if (!issues.has(reason)) issues.set(reason, { count: 0, first: index });
      issues.get(reason).count++;
    }
    function accept(date, description, amount, i, transactionType = '', details = {}) {
      description = clean(description);
      if (!date) return reject('missing or invalid date', i);
      if (!description) return reject('missing description', i);
      if (description.length > 300) return reject('description over 300 characters', i);
      if (!Number.isFinite(amount) || !amount) return reject('invalid or zero amount', i);
      if (/^(?:(?:opening|closing|starting|ending|beginning|previous) balance|balance (?:brought )?forward)$/.test(norm(description))) return reject('balance row', i);
      let category = categorize(description, amount);
      if (category !== 'Investments' && /^(?:xfer|transfer|internal transfer|credit card payment)$/i.test(transactionType)) category = 'Transfers';
      const row = { date, description, amount, category, account };
      if (details.reference || details.postedDate) metadata.set(row, details);
      rows.push(row);
    }
    // Trailing tabs may be meaningful empty columns.
    let text = String(input ?? '').replace(/^\uFEFF/, '').replace(/^[ \r\n]+/, '');
    if (!text.trim()) return stop('This file is empty.');
    if (/^(?:%PDF|PK\x03\x04)/.test(text) || text.includes('\0')) return stop('Use a plain-text CSV, OFX or QFX export.');
    if (/<(?:OFX|STMTTRN)\b/i.test(text)) {
      const tag = (block, name) => unescapeText(block.match(new RegExp('<' + name + '\\s*>\\s*([^<\\r\\n]*)', 'i'))?.[1]);
      if (Array.from(text.matchAll(/<CURDEF>\s*([A-Z]{3})/gi)).some(m => m[1].toUpperCase() !== 'CAD')) return stop('Use a CAD statement. No currency conversion is applied.');
      if ((text.match(/<(?:BANK|CC)ACCTFROM>/gi) || []).length > 1) return stop('Export one account per OFX or QFX file.');
      const blocks = text.split(/<STMTTRN\s*>/i).slice(1);
      for (let i = 0; i < blocks.length; i++) {
        const block = blocks[i].split(/<\/(?:STMTTRN|BANKTRANLIST)>/i, 1)[0];
        if (tag(block, 'CORRECTFITID') || tag(block, 'CORRECTACTION')) {
          reject('correction to an earlier charge, reconcile it manually', i + 1);
          continue;
        }
        const posted = asDate(tag(block, 'DTPOSTED').slice(0, 8));
        const purchased = asDate(tag(block, 'DTUSER').slice(0, 8));
        const name = tag(block, 'NAME'), memo = tag(block, 'MEMO');
        const desc = !name || norm(memo).startsWith(norm(name)) ? memo || name : name;
        const amt = tag(block, 'TRNAMT').replace(/(\.\d\d)0+$/, '$1');
        accept(purchased || posted, desc, -money(amt), i + 1, tag(block, 'TRNTYPE'), {
          reference: tag(block, 'FITID'), source: 'ofx', postedDate: posted
        });
      }
    } else {
      const explicit = text.match(/^sep=([,;\t])\r?\n/i);
      if (explicit) text = text.slice(explicit[0].length);
      // Choose the separator by the number of plausible rows, ignoring quoted commas.
      const sample = text.slice(0, 16000);
      const score = sep => records(sample, sep).reduce((n, r) => n + (r.fields.length >= 3 ? (columns(r.fields) ? 1000 : 1) : 0), 0);
      const sep = explicit?.[1] || [',', ';', '\t'].map(s => [s, score(s)]).sort((a, b) => b[1] - a[1])[0][0];
      const list = records(text, sep);
      if (!list.length) return stop('No statement rows found.');
      let header = null, start = 0;
      for (let i = 0; i < Math.min(list.length, 40); i++) {
        const fields = list[i].fields;
        header = columns(fields);
        if (header) { start = i + 1; break; }
        if (fields.length >= 3 && (asDate(fields[0], 'DMY') || asDate(fields[0], 'MDY'))) break;
      }
      const size = list[0].fields.length;
      const split = header ? header.debit >= 0 && header.credit >= 0
        : (size === 4 || size === 5) && (format === 'td' || (format !== 'amex' && list.slice(0, 50).some(({fields: f}) => f.length === size && (!f[2] || !f[3]))));
      if (!header && (!split && !(size === 3 || (size === 4 && format === 'bank')))) return stop('Could not identify columns. Use Date, Description, Amount or a TD export with separate debit and credit columns.');
      const c = header || { date: 0, desc: 1, debit: 2, credit: 3, amount: 2, size };
      if (c.accountId >= 0) {
        const accounts = new Set(list.slice(start).filter(r => !r.invalid && r.fields.length === c.size)
          .map(r => clean(r.fields[c.accountId]).toLowerCase()).filter(Boolean));
        if (accounts.size > 1) return stop('Export one account per file. These rows refer to multiple accounts.');
      }
      let order = ['MDY', 'DMY', 'YMD'].includes(options.dateOrder) ? options.dateOrder : c.hintedOrder;
      let mdy = false, dmy = false, ambiguous = false;
      for (const { fields } of list.slice(start)) {
        const m = dayPart(fields[c.date]).match(shortDate);
        if (!m) continue;
        if (+m[1] > 12 && +m[2] <= 12) dmy = true;
        else if (+m[2] > 12 && +m[1] <= 12) mdy = true;
        else if (+m[1] !== +m[2]) ambiguous = true;
      }
      if (!order && dmy && mdy) return stop('Mixed date orders detected. Choose a date format or use YYYY-MM-DD.');
      if (!order) order = dmy ? 'DMY' : 'MDY';
      if (ambiguous && !c.hintedOrder && (!options.dateOrder || options.dateOrder === 'auto') && !dmy && !mdy) warnings.push('Ambiguous dates read as month/day/year. Check the dates before importing.');
      if ((order === 'DMY' && mdy) || (order === 'MDY' && dmy)) warnings.push('Some dates conflict with the selected order. Check the date format.');
      const card = format === 'amex' || format === 'card' || (format === 'auto' && (c.amex || /\b(?:amex|american express)\b/i.test(account)));
      let inferred = false;
      for (let i = start; i < list.length; i++) {
        const { fields: f, invalid } = list[i];
        if (invalid || f.length !== c.size) { reject('malformed row or column count', i + 1); continue; }
        if ([f[c.status], f[c.type]].some(s => /^(?:pending|processing|authorized|authorised|awaiting posting|en attente|declined|cancelled|canceled|voided)\b/.test(norm(s)))) {
          reject('pending or unposted entry', i + 1); continue;
        }
        if (c.currency >= 0 && f[c.currency] && f[c.currency].toUpperCase() !== 'CAD') { reject('non-CAD currency', i + 1); continue; }
        let amount;
        if (split) {
          const out = money(f[c.debit], sep !== ','), incoming = money(f[c.credit], sep !== ',');
          if (!Number.isFinite(out) || !Number.isFinite(incoming) || (out && incoming)) { reject('unclear debit or credit', i + 1); continue; }
          amount = Math.abs(out) - Math.abs(incoming);
        } else {
          const raw = f[c.amount], suffix = raw.match(/(CR|DR)$/i)?.[1];
          const type = norm(suffix || f[c.type]);
          amount = money(raw.replace(/(CR|DR)$/i, ''), sep !== ',');
          if (/^(dr|debit|withdrawal|purchase|charge|outflow)$/.test(type)) amount = Math.abs(amount);
          else if (/^(cr|credit|deposit|refund|inflow)$/.test(type)) amount = -Math.abs(amount);
          else { if (!card) amount *= -1; inferred = true; }
        }
        accept(asDate(f[c.date], order), f[c.desc], amount, i + 1, norm(f[c.type]), {
          reference: f[c.reference], source: 'csv',
          postedDate: c.posted >= 0 && c.posted !== c.date ? asDate(f[c.posted], order) : null
        });
      }
      if (inferred && format === 'auto') warnings.push(card ? 'Positive amounts treated as card purchases. Check charges and credits.' : 'Negative amounts treated as purchases. Choose a card format if charges are positive.');
    }
    const seen = new Set();
    for (const r of rows) {
      const stamp = JSON.stringify([r.date, Math.round(r.amount * 100), norm(r.description)]);
      if (seen.has(stamp)) {
        warnings.push('Some lines in this file have the same merchant, day and amount. Verify the number of separate purchases before importing.');
        break;
      }
      seen.add(stamp);
    }
    if (rows.some(r => r.category === 'Transfers' && /\b(?:interac|e ?transfer|e ?tf)\b/.test(norm(r.description)))) warnings.push('Review e-transfers. Reclassify rent, purchases or reimbursements before budgeting.');
    for (const [reason, info] of issues) warnings.push('Skipped ' + info.count + ' (' + reason + ', first at record ' + info.first + ').');
    if (!rows.length && !issues.size) warnings.push('No posted transactions found.');
    return result;
  }

  globalThis.Importer = { parse, prepare, categorize, flagDuplicates, matchRows };
})();
