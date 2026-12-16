// Purchases are positive. Credits reduce fees, gym costs and repeat bills.
(() => {
  'use strict';
  const excluded = new Set(['Transfers', 'Income', 'Investments']);
  const words = text => String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const gymBrand = /\b(?:fit ?(?:4|for) ?less|ymca|good ?life|planet fitness|la fitness|anytime fitness|crunch fitness|equinox|orangetheory|f45|world gym|gold s gym|gym membership|fitness membership|fitness club|gym dues)\b/;
  const debtOrHousing = /\b(?:loans?|mortgage|line of credit|loc payment|rent|loyer|condo fees?|property management|chexy|credit card payment|e transfer)\b/;
  const services = /\b(?:netflix|spotify|disney plus|crave|prime video|amazon prime|youtube premium|apple com bill|icloud|chatgpt|openai|adobe|dropbox|microsoft 365|subscription|membership dues|monthly plan|internet|insurance|hydro|enbridge|rogers|bell mobility|bell canada|telus|fido|koodo|freedom mobile|public mobile|videotron)\b/;
  function financialFee(text) {
    // Don't count a service charge or membership at an arbitrary merchant as bank fees.
    return /^membership fee instal{1,2}ment(?: rebate| reversal)?$/.test(text)
      || /\b(?:purchases?|retail|loan|debit|overdraft|credit card|line of credit|cash advances?|balance transfer) (?:int|interest)\b/.test(text)
      || /\binterest (?:charges?|charged|adjustment|rebate|reversal|refund|(?:on )?(?:your )?(?:retail|purchases?|loans?|overdraft|cash advances?|balance transfers?))\b/.test(text)
      || /\b(?:finance charge|(?:cash advance|balance transfer|over limit|overlimit|nsf|overdraft(?: protection)?|atm|late payment|foreign transaction|bank|card|loan|(?:amex|american express|card) membership|account maintenance) fees?)\b/.test(text)
      || /^(?:(?:amex|american express|credit card|card|loan) )?(?:annual (?:membership )?fee|late fee|interest|fee rebate)(?: (?:credit|refund|rebate|reversal|adjustment))?$/.test(text);
  }
  function isSmall(row, under = 20, text = words(row.description)) {
    const cents = Math.round(Number(row.amount) * 100);
    return !excluded.has(row.category) && row.category !== 'Bills' && row.category !== 'Housing'
      && cents > 0 && cents < under * 100 && !financialFee(text);
  }
  function possibleBill(row, text) {
    if (!text || row.category === 'Housing' || debtOrHousing.test(text)) return false;
    if (gymBrand.test(text) || services.test(text)) return true;
    return row.category === 'Bills'
      && !/\b(?:fee|payment|transfer|interest|amazon|uber|lyft|coffee|cafe|restaurant|market|groceries|walmart|costco)\b/.test(text);
  }
  const monthIndex = date => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));
  const similar = amounts => Math.max(...amounts) * 100 <= Math.min(...amounts) * 115;
  function analyse(transactions, month, day = 31) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new RangeError('Expected YYYY-MM');
    const cutoff = Math.min(31, Math.max(1, Math.trunc(Number(day) || 31)));
    const selected = monthIndex(month);
    const groups = new Map(), fees = [], gym = [], small = [];
    for (const row of transactions) {
      if (excluded.has(row.category) || !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(row.date)) continue;
      const ago = selected - monthIndex(row.date);
      if (ago < 0 || ago > 2 || (!ago && Number(row.date.slice(-2)) > cutoff)) continue;
      const cents = Math.round(Number(row.amount) * 100);
      if (!Number.isSafeInteger(cents) || !cents) continue;
      const text = words(row.description);
      if (financialFee(text)) {
        if (!ago) fees.push(row);
        continue;
      }
      if (!ago) {
        if (gymBrand.test(text)) gym.push(row);
        // Small purchases are gross positive charges below $20, excluding Bills, Housing and fees.
        if (isSmall(row, 20, text)) small.push(row);
      }
      const name = globalThis.Drivers.merchant(row.description);
      if (!text || !possibleBill(row, words(name))) continue;
      if (!groups.has(name)) groups.set(name, {amounts: [0, 0, 0], rows: []});
      const group = groups.get(name);
      group.amounts[ago] += cents;
      if (!ago) group.rows.push(row);
    }
    const recurring = [];
    for (const [name, {amounts, rows}] of groups) {
      const [current, last, older] = amounts;
      if (current <= 0 || last <= 0 || !similar([current, last])) continue;
      const months = older > 0 && similar(amounts) ? 3 : 2;
      const typical = Math.round((current + last + (months === 3 ? older : 0)) / months) / 100;
      recurring.push({name, total: current / 100, rows, months, typical});
    }
    recurring.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
    const summary = rows => ({total: rows.reduce((sum, row) => sum + Math.round(Number(row.amount) * 100), 0) / 100, rows});
    return {fees: summary(fees), recurring, small: summary(small), gym: summary(gym)};
  }
  globalThis.Insights = {analyse, isSmall};
})();
