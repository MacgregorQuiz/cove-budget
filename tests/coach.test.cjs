const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const code = fs.readFileSync(require.resolve('../api/coach.js'), 'utf8');
const local = { OPENAI_API_KEY: 'synthetic-credential' };
const production = { VERCEL: '1', VERCEL_ENV: 'production' };
const host = 'example.test';
const headers = {
  host, origin: 'https://' + host, 'sec-fetch-site': 'same-origin',
  'content-type': 'application/json', 'x-cove-provider': 'openai'
};
const row = { category: 'Social', spend: 63, average: 34, limit: 45, count: 6 };
const body = { months: 3, partial: true, categories: [row] };
const answer = {
  status: 'completed',
  output: [
    { type: 'reasoning', summary: ['hidden'] },
    { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Try one change.' }] }
  ]
};

// An isolated fake runtime per test prevents any use of network or host secrets.
function app(env = local, respond = async () => ({ ok: true, json: async () => answer })) {
  const calls = [];
  const runtime = {
    AbortSignal, Buffer, module: {}, process: { env },
    fetch: async (url, options) => { calls.push({ url, options }); return respond(); }
  };
  vm.runInNewContext(code, runtime);
  async function request(overrides = {}) {
    const res = {
      headers: {},
      setHeader(k, v) { this.headers[k] = v; },
      status(n) { this.code = n; return this; },
      json(value) { this.value = JSON.parse(JSON.stringify(value)); }
    };
    await runtime.module.exports({
      method: 'POST', url: '/api/coach', body, ...overrides,
      headers: { ...headers, ...overrides.headers }
    }, res);
    return res;
  }
  return { request, calls };
}

test('coach reports availability without contacting a provider, and is off without credentials', async () => {
  const off = app({});
  const res = await off.request({ method: 'GET' });
  assert.deepEqual(res.value, { enabled: false, provider: null });
  assert.match(res.headers['Cache-Control'], /no-store/);
  assert.equal((await off.request()).code, 503);
  assert.equal((await off.request({ method: 'OPTIONS' })).code, 405);
  assert.equal(off.calls.length, 0);
  const on = app();
  assert.deepEqual((await on.request({ method: 'GET' })).value, { enabled: true, provider: 'openai' });
  assert.equal(on.calls.length, 0);
});

test('coach requires an exact origin, JSON, reviewed provider and no client credentials', async () => {
  const { request, calls } = app();
  for (const [change, code] of [
    [{ origin: undefined }, 403], [{ origin: 'http://example.test' }, 403],
    [{ origin: 'https://example.test.evil.test' }, 403], [{ 'sec-fetch-site': 'cross-site' }, 403],
    [{ 'content-type': 'text/plain' }, 415], [{ 'content-length': '4097' }, 413],
    [{ 'x-cove-provider': 'gateway' }, 409], [{ 'x-cove-provider': undefined }, 409],
    [{ authorization: 'Bearer fake-input' }, 400], [{ 'x-api-key': 'fake-input' }, 400]
  ]) {
    assert.equal((await request({ headers: change })).code, code);
  }
  assert.equal((await request({ url: '/api/coach?key=fake-input' })).code, 400);
  assert.equal(calls.length, 0);
});

test('only valid, unique, allowlisted aggregate fields can reach a provider', async () => {
  const { request, calls } = app();
  const invalidRows = [
    { ...row, merchant: 'Example' }, { ...row, category: 'Transfers' }, { ...row, category: 'Income' },
    { ...row, spend: 9.12 }, { ...row, average: '21' }, { ...row, count: -1 }, { ...row, limit: null },
    { ...row, category: 'Text from a bank record' }, { ...row, spend: Infinity }, { ...row, limit: 1e9 }
  ];
  for (const sample of [
    'malformed', null, {}, { ...body, months: 61 }, { ...body, months: 0 }, { ...body, partial: 'true' },
    { ...body, account: 'Example' }, { ...body, categories: [] }, { ...body, categories: [row, row] },
    { ...body, categories: Array(13).fill(row) }, ...invalidRows.map(item => ({ ...body, categories: [item] }))
  ]) assert.equal((await request({ body: sample })).code, 400);
  assert.equal(calls.length, 0);
});

test('direct request forwards rounded aggregates only, with no provider storage or tool calls', async () => {
  const { request, calls } = app({ ...local, AI_GATEWAY_API_KEY: 'unused' });
  const input = { ...body, categories: [row, { ...row, category: 'Other', spend: -3 }] };
  const res = await request({
    body: JSON.stringify(input), headers: { cookie: 'private-cookie', 'content-type': 'application/json; charset=UTF-8' }
  });
  assert.deepEqual(res.value, { advice: 'Try one change.' });
  assert.equal(calls.length, 1);
  const [{ url, options }] = calls;
  assert.equal(url, 'https://api.openai.com/v1/responses');
  assert.equal(options.headers.Authorization, 'Bearer ' + local.OPENAI_API_KEY);
  assert.equal(options.redirect, 'error');
  assert.ok(options.signal instanceof AbortSignal);
  assert.equal(JSON.stringify(options).includes('private-cookie'), false);
  const payload = JSON.parse(options.body);
  assert.deepEqual(JSON.parse(payload.input), input);
  assert.equal(payload.model, 'gpt-5.4-mini');
  assert.equal(payload.reasoning.effort, 'none');
  assert.equal(payload.max_output_tokens, 1100);
  assert.equal(payload.store, false);
  assert.deepEqual(payload.tools, []);
});

test('gateway uses its server credential or production runtime token and never exposes it', async () => {
  const runtime = { 'x-vercel-oidc-token': 'fake-runtime', 'x-cove-provider': 'gateway' };
  for (const env of [{}, { VERCEL: '1', VERCEL_ENV: 'preview' }, { VERCEL_ENV: 'production' }]) {
    const off = app({ ...env, VERCEL_OIDC_TOKEN: 'fake-env' });
    assert.equal((await off.request({ method: 'GET', headers: runtime })).value.enabled, false);
  }
  for (const [env, credential] of [
    [production, 'fake-runtime'], [{ ...production, VERCEL_OIDC_TOKEN: 'fake-env' }, 'fake-env'],
    [{ AI_GATEWAY_API_KEY: 'fake-gateway' }, 'fake-gateway']
  ]) {
    const { request, calls } = app(env);
    const get = await request({ method: 'GET', headers: runtime });
    assert.deepEqual(get.value, { enabled: true, provider: 'gateway' });
    const res = await request({ headers: runtime });
    assert.deepEqual(res.value, { advice: 'Try one change.' });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://ai-gateway.vercel.sh/v1/responses');
    assert.equal(calls[0].options.headers.Authorization, 'Bearer ' + credential);
    assert.equal(JSON.parse(calls[0].options.body).model, 'openai/gpt-5.4-mini');
  }
});

test('declines, timeouts and incomplete answers return only safe errors and do not trigger a retry', async () => {
  const gateway = { AI_GATEWAY_API_KEY: 'fake-gateway' };
  for (const status of [401, 402, 403]) {
    const { request, calls } = app(gateway, async () => ({ ok: false, status }));
    const res = await request({ headers: { 'x-cove-provider': 'gateway' } });
    assert.equal(res.code, 502);
    assert.match(res.value.error, /credits/);
    assert.equal(calls.length, 1);
  }
  for (const respond of [
    async () => { throw Error('sensitive timeout details'); },
    async () => ({ ok: false, status: 500, json: async () => ({ error: 'sensitive details' }) }),
    async () => ({ ok: true, json: async () => ({ ...answer, status: 'incomplete' }) })
  ]) {
    const { request, calls } = app(local, respond);
    const res = await request();
    assert.equal(res.code, 502);
    assert.doesNotMatch(res.value.error, /sensitive|synthetic/);
    assert.equal(calls.length, 1);
  }
});

test('warm instances stop after four calls per minute', async () => {
  const { request, calls } = app();
  for (let i = 0; i < 4; i++) assert.equal((await request()).code, 200);
  const res = await request();
  assert.equal(res.code, 429);
  assert.equal(res.headers['Retry-After'], '60');
  assert.equal(calls.length, 4);
});
