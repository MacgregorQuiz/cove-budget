// Spending attribution. Purchases are positive and refunds are negative.
(() => {
  'use strict';
  const excluded = new Set(['Income', 'Investments', 'Transfers']);
  const brands = [
    [/^(?:amazon(?:\.ca|\.com)?|amzn)\s*prime\b/i, 'Amazon Prime'],
    [/^(?:amazon(?:\.ca|\.com)?(?:\s+(?:marketplace|mktp|retail)(?:\s+ca)?)?|amzn(?:\s+(?:mktp|marketplace|retail)(?:\s+ca)?)?)(?:$|\s*\*)/i, 'Amazon'],
    [/^uber\s*(?:\*\s*)?eats\b/i, 'Uber Eats'],
    [/^uber\s*(?:\*\s*)?(?:trip|ride)\b/i, 'Uber'],
    [/^lcbo(?:\s*\/\s*rao)?(?:\s*#?\s*\d+)?$/i, 'LCBO']
  ];
  const upper = new Set(['LCBO', 'TTC', 'ATM', 'TD', 'RBC', 'BMO', 'CIBC', 'VIA', 'IKEA', 'YMCA', 'H&M', 'KFC', 'A&W', 'UPS', 'CFA', 'CAD', 'USA']);
  function merchant(description) {
    const original = String(description ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();
    if (!original) return 'Unknown merchant';
    let name = original.replace(/^(?:sq|square|tst)\s*[*-]\s*/i, '')
      .replace(/\s+(?:\+?1[-. ]?)?\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b/i, ' ')
      .replace(/,\s+/g, ' ').trim();
    // A city or province is only stripped as a trailing location descriptor.
    // Keep the source description intact for the individual transaction view.
    for (let i = 0; i < 3; i++) {
      name = name.replace(/\s+(?:toronto|north york|etobicoke|scarborough|mississauga|vancouver|montr[eé]al|ottawa|calgary|edmonton|winnipeg|halifax|kingston|niagara falls|st\.?\s*catharines)(?:\s+(?:on|qc|ab|bc|mb|ns|ontario|qu[eé]bec))?(?:\s+ca[n]?)?$/i, '')
        .replace(/\s+(?:ON|QC|AB|BC|MB|NS|NL|NB|PE|SK|NT|NU|YT)$/, '')
        .replace(/\s*(?:#\s*|\b(?:store|branch|location)\s+#?\s*)\d{1,7}$/i, '')
        .trim();
    }
    if (!name) name = original;
    for (const [pattern, label] of brands) if (pattern.test(name)) return label;
    return name.split(' ').map(word => {
      if (upper.has(word.toUpperCase())) return word.toUpperCase();
      return word.toLowerCase().replace(/(^|[-/])(\p{L})/gu, (_, start, letter) => start + letter.toUpperCase());
    }).join(' ');
  }

  function compare(transactions, month, category = '', opts = {}) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new RangeError('Expected YYYY-MM');
    const lookback = [3, 6, 12, 24, 36, 60].includes(Number(opts.lookback)) ? Number(opts.lookback) : 3;
    const day = Math.min(31, Math.max(1, Math.trunc(Number(opts.day) || 31)));
    const monthIndex = Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1;
    const observed = new Set(), groups = new Map();
    const rows = [], priorRows = [];
    let total = 0, priorTotal = 0;
    for (const row of transactions) {
      if (excluded.has(row.category) || (opts.account && opts.account !== row.account)) continue;
      if (!/^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.test(row.date)) continue;
      const cents = Math.round(Number(row.amount) * 100);
      if (!Number.isSafeInteger(cents) || !cents) continue;
      const key = row.date.slice(0, 7);
      const ago = monthIndex - (Number(key.slice(0, 4)) * 12 + Number(key.slice(5)) - 1);
      if (ago < 0 || ago > lookback) continue;
      // Observe whole months across categories before applying the common day cutoff.
      if (ago) observed.add(key);
      if (Number(row.date.slice(-2)) > day || (category && category !== row.category)) continue;
      const name = merchant(row.description);
      if (!groups.has(name)) groups.set(name, {name, current: 0, prior: 0, rows: [], priorRows: []});
      const group = groups.get(name);
      if (ago) {
        group.prior += cents;
        priorTotal += cents;
        group.priorRows.push(row);
        priorRows.push(row);
      } else {
        group.current += cents;
        total += cents;
        group.rows.push(row);
        rows.push(row);
      }
    }
    const months = [...observed].sort();
    const n = months.length;
    const mean = n ? Math.round(priorTotal / n) : 0;
    const buckets = [...groups.values()];
    // Allocate fractional-cent remainders so the merchant deltas sum to the category delta.
    let extra = mean;
    for (const g of buckets) {
      g.average = n ? Math.floor(g.prior / n) : 0;
      g.remainder = g.prior - g.average * n;
      extra -= g.average;
    }
    buckets.sort((a, b) => b.remainder - a.remainder || a.name.localeCompare(b.name));
    for (let i = 0; i < extra; i++) buckets[i].average++;
    function metrics(current, average, rows, priorRows) {
      return {
        current: current / 100, average: average / 100, delta: n ? (current - average) / 100 : 0,
        count: rows.length, priorCount: priorRows.length, rows, priorRows
      };
    }
    const drivers = buckets.map(g => ({name: g.name, ...metrics(g.current, g.average, g.rows, g.priorRows)}))
      .sort((a, b) => b.delta - a.delta || b.current - a.current || a.name.localeCompare(b.name));
    return {months, ...metrics(total, mean, rows, priorRows), drivers};
  }
  globalThis.Drivers = {compare, merchant};
})();
