'use strict';

// Vercel Authentication protects the entire deployment, including this route.
// Never treat an Origin header or an identity supplied by the caller as a login.
const categories = new Set([
  'Housing', 'Social', 'Groceries', 'Dining', 'Shopping', 'Transport',
  'Travel', 'Health', 'Bills', 'Entertainment', 'Education', 'Other'
]);
const maxBytes = 4096;
const calls = []; // Per warm function instance, across all authenticated callers.

const instructions = [
  'You help someone review their own personal spending in Canada. Give two or three practical suggestions in under 140 words.',
  'Each suggestion should name a supplied category, a measured observation, and one concrete action the person could try. Use plain text with one paragraph per suggestion.',
  'All amounts are rounded CAD. Spend is net of refunds. Count is the number of purchase transactions excluding credits.',
  'Average is mean net spending for the same period of each of the prior months with recorded activity. Months is the number of observed comparison months. When months is zero ignore averages.',
  'Limit is a full monthly budget. Ignore zero limits because a limit may be absent or fully used by a rollover. If partial is true, say the figures are incomplete, use same-period comparisons only and do not project a full month.',
  'When useful, describe a modest hypothetical reduction with its dollar effect. Distinguish estimates from recorded costs. Avoid double counting, false precision and promises of savings.',
  'No income or merchant data is provided. Do not infer income, ability to pay, merchants, subscriptions, recurring charges or unreported spending. Avoid suggesting cuts to necessary care or essentials.',
  'If evidence is weak, explain what to check instead of guessing. No tax, investment, credit or medical advice. No links, Markdown, headings, colons or semicolons.'
].join(' ');

function sameOrigin(headers) {
  const { host, origin } = headers;
  if (typeof host !== 'string' || typeof origin !== 'string') return false;
  if (headers['sec-fetch-site'] && headers['sec-fetch-site'] !== 'same-origin') return false;
  if (origin === 'https://' + host) return true;
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) && origin === 'http://' + host;
}

function exact(obj, fields) {
  return obj !== null && typeof obj === 'object' && !Array.isArray(obj) &&
    Object.keys(obj).length === fields.length && fields.every(k => Object.hasOwn(obj, k));
}

function whole(n, min, max) {
  return Number.isSafeInteger(n) && n >= min && n <= max;
}

// Reconstruct rather than forwarding a request body or any client headers.
function summary(body) {
  if (Buffer.isBuffer(body)) body = body.toString('utf8');
  if (typeof body === 'string') {
    if (Buffer.byteLength(body) > maxBytes) return null;
    body = JSON.parse(body);
  }
  if (!exact(body, ['months', 'partial', 'categories']) || !whole(body.months, 0, 60) ||
      typeof body.partial !== 'boolean' || !Array.isArray(body.categories) ||
      !body.categories.length || body.categories.length > categories.size) return null;
  const seen = new Set();
  const result = { months: body.months, partial: body.partial, categories: [] };
  for (const item of body.categories) {
    if (!exact(item, ['category', 'spend', 'average', 'limit', 'count'])) return null;
    const { category, spend, average, limit, count } = item;
    if (!categories.has(category) || seen.has(category) || !whole(spend, -1e6, 1e6) ||
        !whole(average, -1e6, 1e6) || (!body.months && average !== 0) ||
        !whole(limit, 0, 1e6) || !whole(count, 0, 1e5)) return null;
    seen.add(category);
    result.categories.push({ category, spend, average, limit, count });
  }
  return result;
}

function takeSlot() {
  const now = Date.now();
  while (calls.length && calls[0] <= now - 60000) calls.shift();
  if (calls.length >= 4) return false;
  calls.push(now);
  return true;
}

function readAdvice(data) {
  if (data?.status !== 'completed' || !Array.isArray(data.output)) return '';
  const parts = [];
  for (const message of data.output) {
    if (message.type !== 'message' || message.role !== 'assistant' || !Array.isArray(message.content)) continue;
    for (const chunk of message.content) {
      if (chunk.type !== 'output_text' || typeof chunk.text !== 'string') return '';
      parts.push(chunk.text);
    }
  }
  const advice = parts.join('\n').trim();
  return advice.length <= 2400 ? advice : '';
}

// A single destination per request. Never silently change providers after a
// rejection, a timeout, or a billing issue.
function configuration(headers) {
  const env = process.env;
  const direct = env.OPENAI_API_KEY?.trim();
  const production = env.VERCEL === '1' && env.VERCEL_ENV === 'production';
  // The production runtime token, if present, goes only to Vercel's gateway
  // for validation. It is never proof of the caller's identity in Fiorino.
  const oidc = production && (env.VERCEL_OIDC_TOKEN?.trim() || headers?.['x-vercel-oidc-token']);
  const gateway = env.AI_GATEWAY_API_KEY?.trim() || oidc;
  const key = direct || gateway;
  const model = (direct && env.OPENAI_MODEL?.trim()) || 'gpt-5.4-mini';
  if (typeof key !== 'string' || !key || /\s/.test(key) || !/^[\w.-]{1,80}$/.test(model)) return null;
  return {
    key,
    provider: direct ? 'openai' : 'gateway',
    model: direct ? model : 'openai/' + model,
    url: direct ? 'https://api.openai.com/v1/responses' : 'https://ai-gateway.vercel.sh/v1/responses'
  };
}

module.exports = async function coach(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  const error = (code, message) => res.status(code).json({ error: message });
  const config = configuration(req.headers);
  if (req.method === 'GET') return res.status(200).json({ enabled: !!config, provider: config?.provider || null });
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return error(405, 'Use GET or POST.');
  }
  if (!sameOrigin(req.headers)) return error(403, 'Open the coach from Fiorino.');
  if (!config) return error(503, 'The optional coach is off. Local spending insights are available.');
  const { provider, model, key, url } = config;
  if (req.headers['x-cove-provider'] !== provider) {
    return error(409, 'The coach provider changed. Please reopen the preview before sending.');
  }
  if (req.headers.authorization !== undefined || req.headers['x-api-key'] !== undefined ||
      req.url?.includes('?')) return error(400, 'Send only a spending summary.');
  if (!/^application\/json(?:\s*;\s*charset\s*=\s*"?utf-8"?)?$/i.test(req.headers['content-type'] || '')) {
    return error(415, 'A JSON summary is required.');
  }
  if (Number(req.headers['content-length']) > maxBytes) return error(413, 'The summary is too large.');
  let data;
  try { data = summary(req.body); } catch { data = null; }
  if (!data) return error(400, 'Check the rounded category totals and comparison period.');
  if (!takeSlot()) {
    res.setHeader('Retry-After', '60');
    return error(429, 'Wait a minute before requesting more suggestions.');
  }
  try {
    const upstream = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      redirect: 'error',
      signal: AbortSignal.timeout(18000),
      body: JSON.stringify({
        model, store: false, tools: [], max_output_tokens: 1100,
        ...(/^(openai\/)?gpt-5\.4/.test(model) ? { reasoning: { effort: 'none' } } : {}),
        instructions, input: JSON.stringify(data)
      })
    });
    if (upstream.ok) {
      const advice = readAdvice(await upstream.json());
      if (advice && !advice.includes(key)) return res.status(200).json({ advice });
    } else if (provider === 'gateway' && [401, 402, 403].includes(upstream.status)) {
      const reason = upstream.status === 401 ? 'could not authenticate. Check the server credentials and credits.' :
        upstream.status === 402 ? 'needs available credits for this model.' :
        'denied access. Check card verification, free credits and model access in the Vercel dashboard.';
      return error(502, 'Vercel AI Gateway ' + reason);
    }
  } catch {
    // Neither upstream errors nor user data belong in logs or client responses.
  }
  return error(502, 'The coach could not respond. Your local insights are still available.');
};
