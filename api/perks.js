'use strict';

// Fetch the same public list for everyone. Never send a query, card, location,
// merchant name, cookie, or any part of the request to the upstream provider.
const source = 'https://www.prestocard.ca/en/perks-offers/perks';
const maxBytes = 4 * 1024 * 1024;
const entities = new Map(Object.entries({
  amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', ensp: ' ', emsp: ' ',
  ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”',
  eacute: 'é', trade: '™', reg: '®', percnt: '%', dollar: '$'
}));

function plain(s) {
  return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (_, key) => {
    key = key.toLowerCase();
    if (!key.startsWith('#')) return entities.get(key) ?? '�';
    const value = key[1] === 'x' ? parseInt(key.slice(2),16) : Number(key.slice(1));
    return value > 0 && value <= 0x10ffff ? String.fromCodePoint(value) : '�';
  }).replace(/[ \t\n\r\u00a0]+/g,' ').trim();
}

function safe(value, length) {
  return value.length >= 2 && value.length <= length &&
    !/[<>\\\p{C}�]|[a-z][a-z0-9+.-]*:|\/\/|www\.|\b[a-z0-9-]+\.[a-z]{2,}\b|&[#\w]+;/iu.test(value);
}

// Read visible card headings and their adjacent text. Scripts, comments,
// images, hrefs, markup and unrelated page data never enter the response.
function readOffers(html) {
  const list = [], seen = new Set();
  const blocks = new Set(['p','div','h1','h2','h3','h4','h5','h6','button','a','li','section','article','br','img']);
  let line = '', pending = [], candidate = null, inName = false, tags = 0;
  function flush() {
    const text = plain(line);
    line = '';
    if (!text) return;
    if (inName && candidate) {
      candidate.merchant = (candidate.merchant + ' ' + text).trim();
    } else if (candidate) {
      if (/^view more$/i.test(text)) {
        const {merchant,offer,mode} = candidate;
        const key = (merchant + '|' + offer).toLowerCase();
        if (safe(merchant,90) && safe(offer,160) && !seen.has(key)) {
          list.push({merchant,offer,mode});
          seen.add(key);
        }
        candidate = null;
        pending = [];
      } else if (/^(?:online|in person|(?:online (?:and|or|&) in person|in person (?:and|or|&) online))$/i.test(text)) {
        candidate.mode = /online/i.test(text) ? (/in person/i.test(text) ? 'Online or in person' : 'Online') : 'In person';
      }
    }
    pending.push(text);
    if (pending.length > 3) pending.shift();
  }

  const tagsRe = /<!--|<\/?[a-z][^<>]{0,8192}>|<![^<>]{1,200}>/gi;
  let start = 0, match;
  while (list.length < 80 && (match = tagsRe.exec(html))) {
    if (++tags > 80000) break;
    const token = match[0];
    line = (line + html.slice(start,match.index)).slice(0,512);
    start = tagsRe.lastIndex;
    const tag = token.match(/^<\/?([a-z0-9-]+)/i)?.[1].toLowerCase();
    const close = token.startsWith('</');
    if (token === '<!--' || (!close && ['script','style','noscript','svg','template'].includes(tag))) {
      const end = token === '<!--' ? /-->/g : new RegExp('</'+tag+'\\s*>','gi');
      end.lastIndex = start;
      if (!end.exec(html)) break;
      start = tagsRe.lastIndex = end.lastIndex;
      continue;
    }
    if (!blocks.has(tag)) continue;
    flush();
    if (tag !== 'h4') continue;
    inName = !close;
    if (inName) {
      const offer = pending.at(-1) || '';
      candidate = /%|\$\s?\d|\b(?:free|discount|off|complimentary|save|bogo)\b/i.test(offer)
        ? {merchant:'',offer,mode:''} : null;
      pending = [];
    }
  }
  return list;
}

async function download() {
  const response = await fetch(source, {
    method:'GET', redirect:'error', credentials:'omit', signal:AbortSignal.timeout(6500),
    headers:{Accept:'text/html','Accept-Language':'en-CA,en;q=0.9'}
  });
  if (!response.ok || !/^text\/html\b/i.test(response.headers.get('content-type') || '') ||
      Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel();
    throw Error('Unavailable');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8',{fatal:true});
  let html = '', size = 0;
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) throw Error('Too large');
      html += decoder.decode(value,{stream:true});
    }
    html += decoder.decode();
  } finally {
    await reader.cancel().catch(()=>{});
  }
  const offers = readOffers(html);
  if (!offers.length) throw Error('No listings');
  return {asOf:new Date().toISOString(), offers};
}

let pending;
module.exports = async function perks(req,res) {
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Cache-Control','no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow','GET');
    return res.status(405).json({asOf:null,offers:[],error:'Use GET.'});
  }
  if (req.url?.includes('?')) {
    return res.status(400).json({asOf:null,offers:[],error:'No search parameters accepted.'});
  }
  try {
    pending ||= download().finally(()=>{pending=undefined;});
    const result = await pending;
    res.setHeader('Cache-Control','public, max-age=300');
    res.setHeader('Vercel-CDN-Cache-Control','public, s-maxage=3600, stale-while-revalidate=600');
    return res.status(200).json(result);
  } catch {
    return res.status(503).json({asOf:null,offers:[],error:'Public PRESTO offers unavailable. Check the provider directly.'});
  }
};
