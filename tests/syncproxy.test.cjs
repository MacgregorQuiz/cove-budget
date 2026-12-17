'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../api/plan.js'), 'utf8');
const host = 'cove-budget.vercel.app';
const service = 'a1'.repeat(32);
const secret = 'ef'.repeat(32);
const rev = Buffer.from('"abc123"').toString('base64url');
const next = Buffer.from('"def456"').toString('base64url');
const base64 = n => Buffer.alloc(n, 7).toString('base64');
const envelope = { cove:1, salt:base64(16), iv:base64(12), ciphertext:base64(17) };
const read = { action:'read' };
const write = { action:'write', rev:'', secret, envelope };

// Only test doubles enter the isolated handler. No host configuration or real fetch.
function proxy(settings = {}) {
  const calls = [], logs = [];
  const env = { VERCEL_ENV:'production', COVE_INBOX_SERVICE:service, ...settings };
  const module = {};
  const log = (...args) => logs.push(args);
  let reply;
  vm.runInNewContext(source, {
    module, process:{env}, Buffer, AbortSignal, Headers, Response, TextEncoder,
    console:{log, warn:log, error:log, info:log, debug:log},
    async fetch(url, options) {
      calls.push({url, options});
      if (reply instanceof Error) throw reply;
      return reply instanceof Response ? reply : Response.json(reply);
    }
  });
  async function run(body, upstream = {ok:true, rev:''}, overrides = {}) {
    reply = upstream;
    const headers = {host, origin:'https://' + host, 'sec-fetch-site':'same-origin',
      'content-type':'application/json', 'x-cove-sync':'1', ...overrides.headers};
    const result = {headers:{}};
    const res = {
      status(n) { result.status = n; return res; },
      setHeader(k,v) { result.headers[k.toLowerCase()] = v; },
      json(v) { result.body = JSON.parse(JSON.stringify(v)); }
    };
    await module.exports({method:'POST', url:'/api/plan', body, ...overrides, headers}, res);
    assert.match(result.headers['cache-control'], /no-store/);
    assert.equal(result.headers['access-control-allow-origin'], undefined);
    assert.equal(logs.length, 0);
    for (const value of [service, secret, 'private detail']) assert.ok(!JSON.stringify(result).includes(value));
    if (result.status !== 200) assert.deepEqual(result.body, {ok:false});
    return result;
  }
  return {run, calls};
}

test('only same-origin production clients with the sync marker can use the proxy', async () => {
  const {run, calls} = proxy();
  for (const method of ['GET', 'OPTIONS', 'DELETE', 'PUT'])
    assert.equal((await run(read, undefined, {method})).status, 405);
  for (const headers of [
    {origin:undefined}, {origin:'null'}, {origin:'https://' + host + '.invalid'}, {origin:'http://' + host},
    {host:'preview.invalid'}, {'sec-fetch-site':'cross-site'}, {'sec-fetch-site':'same-site'},
    {'x-cove-sync':undefined}, {'x-cove-sync':'0'}
  ]) assert.equal((await run(read, undefined, {headers})).status, 403);
  assert.ok([400,403].includes((await run(read, undefined, {url:'/api/plan?path=x'})).status));
  for (const type of ['text/plain', 'application/jsonx', undefined])
    assert.ok([400,415].includes((await run(read, undefined, {headers:{'content-type':type}})).status));
  assert.equal(calls.length, 0);
  for (const settings of [{VERCEL_ENV:'preview'}, {VERCEL_ENV:undefined}, {COVE_INBOX_SERVICE:undefined}]) {
    const disabled = proxy(settings);
    assert.equal((await disabled.run(read)).status, 503);
    assert.equal(disabled.calls.length, 0);
  }
});

test('fixed upstream receives only the sync protocol and server credentials', async () => {
  const {run, calls} = proxy();
  for (const [request, response] of [
    [read, {ok:true, rev:''}],
    [{...read, rev:''}, {ok:true, rev, envelope}],
    [{...read, rev}, {ok:true, rev, unchanged:true}],
    [{...read, rev}, {ok:true, rev:next, envelope}],
    [write, {ok:true, rev}],
    [{...write, rev}, {ok:true, rev:next}]
  ]) {
    const headers = {cookie:'private detail', 'x-cove-service':'private detail', 'content-type':'application/json; charset=utf-8'};
    const result = await run(request, response, {headers});
    assert.equal(result.status, 200);
    assert.deepEqual(result.body, response);
    const {url, options} = calls.at(-1);
    assert.equal(url, 'https://cove-daily-mtkboo.vercel.app/api/plan');
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    assert.equal(options.cache, 'no-store');
    const sent = new Headers(options.headers);
    assert.equal(sent.get('x-cove-service'), service);
    assert.equal(sent.get('content-type'), 'application/json');
    assert.deepEqual([...sent.keys()].sort(), ['content-type', 'x-cove-service']);
    assert.deepEqual(JSON.parse(options.body), request);
  }
  assert.equal(calls.length, 6);
});

test('unknown fields, bad revisions, malformed v1 bytes and plaintext never reach the relay', async () => {
  const {run, calls} = proxy();
  const invalid = [null, [], '{', {}, {action:'delete'}, {...read, secret}, {...read, path:'x'},
    {...write, plan:'private detail'}, {action:'write', secret, envelope},
    ...[null, 42, '*', 'a/b', 'x'.repeat(257)].flatMap(rev => [{...read, rev}, {...write, rev}])];
  for (const patch of [
    {cove:'1'}, {cove:2}, {salt:base64(15)}, {iv:base64(11)}, {salt:envelope.salt.slice(0,-2)},
    {ciphertext:base64(16)}, {ciphertext:base64(17) + '\n'}, {ciphertext:null}, {plaintext:'private detail'}
  ]) invalid.push({...write, envelope:{...envelope, ...patch}});
  for (const request of invalid) assert.equal((await run(request)).status, 400);
  for (const value of [secret.toUpperCase(), secret.slice(1), '', 42, null])
    assert.equal((await run({...write, secret:value})).status, 403);
  assert.equal(calls.length, 0);
});

test('the compact envelope size cap includes metadata and excludes the write wrapper', async () => {
  const {run, calls} = proxy();
  const overhead = Buffer.byteLength(JSON.stringify({...envelope, ciphertext:''}));
  const ciphertext = 'A'.repeat(Math.floor((3500000 - overhead) / 4) * 4);
  const large = text => ({...write, envelope:{...envelope, ciphertext:text}});
  assert.equal((await run(large(ciphertext + 'AAAA'))).status, 413);
  assert.equal(calls.length, 0);
  assert.equal((await run(large(ciphertext), {ok:true, rev})).status, 200);
  assert.equal(calls.length, 1);
});

test('stale and unauthorized writes retain their status and storage or network errors stay private', async () => {
  const {run} = proxy();
  for (const status of [403,409,500]) {
    const error = Response.json({secret, error:'private detail'}, {status});
    assert.equal((await run(write, error)).status, status === 500 ? 503 : status);
  }
  for (const reply of [new Error('private detail'), new Response('private detail'),
    {ok:false}, {ok:true}, {ok:true, rev}, {ok:true, rev:'', envelope},
    {ok:true, rev, unchanged:true}, {ok:true, rev, envelope:{...envelope, plan:'private detail'}}])
    assert.equal((await run(read, reply)).status, 503);
  assert.equal((await run({...read, rev}, {ok:true, rev:next, unchanged:true})).status, 503);
  assert.equal((await run(write, {ok:true, rev:''})).status, 503);
});
