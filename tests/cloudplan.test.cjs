'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {createHash} = require('node:crypto');
const cloud = require('../connector/cloudplan.js');
require('../vault.js');
const source = fs.readFileSync(require.resolve('../connector/api/plan.js'), 'utf8');
const key = 'ad'.repeat(32);
const secret = 'ce'.repeat(32);
const hash = text => createHash('sha256').update(text).digest('hex');
const encode = size => Buffer.alloc(size, 6).toString('base64');
const envelope = {cove:1, salt:encode(16), iv:encode(12), ciphertext:encode(17)};
const write = {action:'write', rev:'', secret, envelope};
const read = {action:'read'};

// A private store with conditional reads, no-overwrite creates and atomic If-Match updates.
function storage() {
  class BlobPreconditionFailedError extends Error {}
  const files = new Map(), reads = [], writes = [];
  return {
    files, reads, writes, BlobPreconditionFailedError,
    async get(path, options) {
      reads.push({path, options});
      if (this.getError) throw Error('private detail');
      const body = files.get(path);
      if (!body) return null;
      const blob = {etag:'"' + hash(body) + '"', size:Buffer.byteLength(body)};
      if (this.invalidMetadata) blob.etag = this.invalidMetadata;
      if (options.ifNoneMatch === blob.etag) return {statusCode:304, blob, stream:null};
      return {statusCode:200, blob, stream:new Response(body).body};
    },
    async put(path, text, options) {
      writes.push({path, options, text});
      if (this.putError) throw Error('private detail');
      const existing = files.get(path);
      if (!options.allowOverwrite && existing) throw Error('private detail: already exists');
      if (options.ifMatch && (!existing || options.ifMatch !== '"' + hash(existing) + '"'))
        throw new BlobPreconditionFailedError('private detail');
      files.set(path, text);
      if (this.lostReply) throw Error('private detail');
      return {etag:'"' + hash(text) + '"', url:'private detail'};
    }
  };
}

function relay(blob = storage(), env = {}) {
  const settings = {VERCEL_ENV:'production', COVE_INBOX_SERVICE:key, ...env};
  const module = {};
  const logs = [];
  const log = (...args) => logs.push(args);
  vm.runInNewContext(source, {
    module, Buffer, process:{env:settings},
    console:{log, warn:log, error:log, info:log},
    require(path) {
      assert.equal(path, '../cloudplan.js');
      return {...cloud, sync:(body, config) => cloud.sync(body, config, async () => blob)};
    }
  });
  async function run(body, headers = {}, overrides = {}) {
    const result = {headers:{}};
    const res = {
      setHeader(name, val) { result.headers[name.toLowerCase()] = val; },
      status(code) { result.status = code; return res; },
      json(value) { result.body = JSON.parse(JSON.stringify(value)); }
    };
    const req = {method:'POST', url:'/api/plan', body, headers:{
      'content-type':'application/json', 'x-cove-service':settings.COVE_INBOX_SERVICE, ...headers
    }, ...overrides};
    await module.exports(req, res);
    assert.match(result.headers['cache-control'], /no-store/);
    assert.equal(result.headers['access-control-allow-origin'], undefined);
    assert.equal(logs.length, 0);
    for (const text of [key, secret, hash(secret), 'private detail', 'plans/'])
      assert.ok(!JSON.stringify(result).includes(text));
    if (result.status !== 200) assert.deepEqual(result.body, {ok:false});
    return result;
  }
  return {run, blob};
}

test('only authenticated production service POSTs can touch storage', async () => {
  const {run, blob} = relay();
  for (const headers of [{origin:'null'}, {origin:''}, {origin:'https://cove-budget.vercel.app'},
    {'x-cove-service':undefined}, {'x-cove-service':secret}, {'x-cove-service':key.toUpperCase()},
    {'x-cove-service':[key]}]) assert.equal((await run(read, headers)).status, 403);
  for (const method of ['GET','OPTIONS','DELETE','PATCH'])
    assert.equal((await run(read, {}, {method})).status, 405);
  assert.equal((await run(read, {}, {url:'/api/plan?path=other'})).status, 400);
  assert.equal((await run(read, {'content-type':'application/jsonp'})).status, 415);
  assert.equal((await run(read, {'content-length':'4000000'})).status, 413);
  for (const env of [{VERCEL_ENV:'preview'}, {VERCEL_ENV:undefined}, {COVE_INBOX_SERVICE:undefined},
    {COVE_INBOX_SERVICE:'123'}]) assert.equal((await relay(blob, env).run(read)).status, 403);
  assert.equal(blob.reads.length + blob.writes.length, 0);
});

test('malformed, unsealed, noncanonical and oversized envelopes are rejected before storage', async () => {
  const {run, blob} = relay();
  for (const body of [undefined, null, [], 'bad json', {action:'delete'}, {...read, rev:1},
    {...read, rev:'*'}, {...write, rev:'../path'}, {...write, path:'other'}, {...read, secret},
    {...write, envelope:{plaintext:'private detail'}}, {action:'write', secret, envelope},
    ...[{salt:encode(15)}, {iv:encode(13)}, {ciphertext:encode(16)}, {ciphertext:encode(17) + ' '},
      {ciphertext:encode(17).slice(0,-1)}, {cove:'1'}, {note:'private detail'}]
      .map(patch => ({...write, envelope:{...envelope, ...patch}}))])
    assert.equal((await run(body)).status, 400);
  for (const invalid of [null, secret.toUpperCase(), [secret], '123'])
    assert.equal((await run({...write, secret:invalid})).status, 403);
  const overhead = Buffer.byteLength(JSON.stringify({...envelope, ciphertext:''}));
  const ciphertext = 'A'.repeat(4 * Math.floor((3_500_000 - overhead) / 4));
  const large = text => ({...write, envelope:{...envelope, ciphertext:text}});
  assert.equal((await run(large(ciphertext + 'AAAA'))).status, 413);
  assert.equal(blob.reads.length + blob.writes.length, 0);
  assert.equal((await run(large(ciphertext))).status, 200);
  assert.equal((await run(read)).body.envelope.ciphertext.length, ciphertext.length);
});

test('real Vault v1 ciphertext round-trips privately with no plaintext, client secret or storage details', async () => {
  const {run, blob} = relay();
  const password = 'synthetic test passphrase';
  const data = {cloud:{secret}, plan:'synthetic private note'};
  const sealed = await Vault.seal(await Vault.create(password), data);
  assert.deepEqual((await run(JSON.stringify(read))).body, {ok:true, rev:''});
  assert.equal((await run({...write, rev:'stale'})).status, 409);
  const first = await run(Buffer.from(JSON.stringify({...write, envelope:sealed})));
  const {rev} = first.body;
  assert.match(rev, /^[a-zA-Z0-9_-]{1,256}$/);
  assert.deepEqual(first.body, {ok:true, rev});
  const [{path, options, text}] = blob.writes;
  assert.match(path, /^plans\/[0-9a-f]{64}\.json$/);
  assert.equal(options.access, 'private');
  assert.equal(options.allowOverwrite, false);
  assert.equal(options.addRandomSuffix, false);
  assert.equal(options.ifMatch, undefined);
  assert.equal(options.ttlDays, undefined);
  assert.equal(JSON.parse(text).secretHash, hash(secret));
  for (const value of [key, secret, password, data.plan]) assert.ok(!(text + path).includes(value));
  const got = await run({...read, rev:'old'});
  assert.deepEqual(got.body, {ok:true, rev, envelope:sealed});
  assert.deepEqual((await Vault.open(got.body.envelope, password)).data, data);
  assert.deepEqual((await run({...read, rev})).body, {ok:true, rev, unchanged:true});
  assert.equal(blob.reads.at(-1).options.ifNoneMatch, '"' + hash(text) + '"');
  assert.ok(blob.reads.every(r => r.path === path && r.options.access === 'private' && r.options.useCache === false));
  const other = relay(blob, {COVE_INBOX_SERVICE:'ac'.repeat(32)});
  assert.deepEqual((await other.run(read)).body, {ok:true, rev:''});
  assert.notEqual(blob.reads.at(-1).path, path);
});

test('only one concurrent creator or editor wins, stale or unauthorized writes never replace a plan', async () => {
  const {run, blob} = relay();
  const create = await Promise.all([run(write), run(write)]);
  assert.deepEqual(create.map(r => r.status).sort(), [200,409]);
  const {rev} = create.find(r => r.status === 200).body;
  const start = blob.writes.length;
  assert.equal(start, 2);
  assert.equal((await run(write)).status, 409);
  assert.equal((await run({...write, rev, secret:'ef'.repeat(32)})).status, 403);
  assert.equal(blob.writes.length, start);
  const edit = n => ({...write, rev, envelope:{...envelope, ciphertext:encode(n)}});
  const races = await Promise.all([run(edit(19)), run(edit(20))]);
  assert.deepEqual(races.map(r => r.status).sort(), [200,409]);
  const index = races.findIndex(r => r.status === 200);
  const latest = races[index].body.rev;
  assert.notEqual(latest, rev);
  assert.equal(blob.writes.length, start + 2);
  for (const {options} of blob.writes.slice(start)) {
    assert.equal(options.allowOverwrite, true);
    assert.equal(options.ifMatch, Buffer.from(rev, 'base64url').toString());
  }
  assert.equal((await run(edit(21))).status, 409);
  assert.deepEqual((await run({...read, rev})).body, {ok:true, rev:latest, envelope:edit(19 + index).envelope});
  const resend = await run({...edit(19 + index), rev:latest});
  assert.equal(resend.status, 200);
  assert.notEqual(resend.body.rev, latest);
});

test('a weak delivery tag requires the matching strong storage tag before a conditional update', async () => {
  const {run,blob} = relay();
  const created = await run(write);
  const rev = created.body.rev;
  const tag = Buffer.from(rev,'base64url').toString();
  blob.invalidMetadata = 'W/' + tag;
  assert.equal((await run(read)).status,503);
  blob.head = async pathname => ({pathname,etag:'"another-version"'});
  assert.equal((await run({...write,rev})).status,503);
  assert.equal(blob.writes.length,1);
  blob.head = async pathname => ({pathname,etag:tag});
  assert.equal((await run(read)).body.rev,rev);
  assert.equal((await run({...write,rev})).status,200);
  assert.equal(blob.writes.at(-1).options.ifMatch,tag);
});

test('malformed storage and outages fail closed, a lost reply is confirmed without retrying', async () => {
  const {run, blob} = relay();
  blob.getError = true;
  assert.equal((await run(read)).status, 503);
  assert.equal((await run(write)).status, 503);
  assert.equal(blob.writes.length, 0);
  blob.getError = false;
  blob.putError = true;
  assert.equal((await run(write)).status, 503);
  blob.putError = false;
  blob.lostReply = true;
  const saved = await run(write);
  assert.equal(saved.status, 200);
  assert.equal(blob.writes.length, 2);
  assert.equal(saved.body.rev, (await run(read)).body.rev);
  const {path, text} = blob.writes.at(-1);
  blob.invalidMetadata = '*';
  assert.equal((await run(read)).status, 503);
  blob.invalidMetadata = null;
  for (const value of ['private detail', '{}', JSON.stringify({...JSON.parse(text), secret}),
    JSON.stringify({...JSON.parse(text), envelope:{cove:1}})]) {
    blob.files.set(path, value);
    assert.equal((await run(read)).status, 503);
    assert.equal((await run(write)).status, 503);
  }
  assert.equal(blob.writes.length, 2);
});
