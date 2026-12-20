'use strict';

const {createHash, randomBytes, timingSafeEqual} = require('node:crypto');
const maxEnvelopeBytes = 3_500_000;
const maxRequestBytes = maxEnvelopeBytes + 1024;
const hex = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const validRev = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{0,256}$/.test(value);
const equal = (a, b) => hex(a) && hex(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const hash = text => createHash('sha256').update(text).digest('hex');
const exact = (v, fields) => !!v && typeof v === 'object' && !Array.isArray(v) &&
  Object.keys(v).length === fields.length && fields.every(key => Object.hasOwn(v, key));

class PlanError extends Error {
  constructor(status) {
    super('Plan unavailable');
    this.status = status;
  }
}
function fail(status) { throw new PlanError(status); }

// The relay checks the v1 wire format. Only the client can authenticate the AES-GCM tag.
function base64(text, size) {
  if (typeof text !== 'string' || (size && text.length !== 4 * Math.ceil(size / 3))) return false;
  const bytes = Buffer.from(text, 'base64');
  return (size ? bytes.length === size : bytes.length > 16) && bytes.toString('base64') === text;
}
function envelopeError(value) {
  if (!exact(value, ['cove','salt','iv','ciphertext']) || value.cove !== 1 ||
      !base64(value.salt, 16) || !base64(value.iv, 12) || typeof value.ciphertext !== 'string') return 400;
  if (Buffer.byteLength(JSON.stringify(value)) > maxEnvelopeBytes) return 413;
  if (!base64(value.ciphertext)) return 400;
}
function validate(input) {
  if (input?.action === 'read') {
    if (exact(input, ['action']) || (exact(input, ['action','rev']) && validRev(input.rev))) return;
    fail(400);
  }
  if (input?.action !== 'write' || !exact(input, ['action','rev','secret','envelope']) ||
      !validRev(input.rev)) fail(400);
  if (!hex(input.secret)) fail(403);
  const invalid = envelopeError(input.envelope);
  if (invalid) fail(invalid);
}

// Opaque to the client. Only a single, strongly quoted ETag may become a conditional header.
const validTag = tag => typeof tag === 'string' && /^"[a-zA-Z0-9._:+/=~-]{1,190}"$/.test(tag);
// Some HTTP responses contain a weak delivery validator, e.g. after
// compression. Only storage metadata can supply the actual write validator.
// A changed object must never be assigned to the downloaded bytes.
async function storageTag(blob, path, tag) {
  if (validTag(tag)) return tag;
  if (typeof tag !== 'string' || !tag.startsWith('W/')) fail(503);
  const candidate = tag.slice(2);
  if (!validTag(candidate) || typeof blob.head !== 'function') fail(503);
  const info = await blob.head(path);
  if (info.pathname !== path || !validTag(info.etag) || info.etag !== candidate) fail(503);
  return info.etag;
}
function revision(tag) {
  if (!validTag(tag)) fail(503);
  return Buffer.from(tag).toString('base64url');
}
function readTag(rev) {
  if (!rev) return;
  const tag = Buffer.from(rev, 'base64url').toString();
  if (validTag(tag) && revision(tag) === rev) return tag;
}

async function current(blob, path, rev) {
  const options = {access:'private', useCache:false};
  const tag = readTag(rev);
  if (tag) options.ifNoneMatch = tag;
  const result = await blob.get(path, options);
  if (result === null) return {rev:''};
  if (tag && result?.statusCode === 304) return {rev};
  if (result?.statusCode !== 200 || !result.stream || result.blob?.size > maxRequestBytes) fail(503);
  const observed = result.blob?.etag;
  const record = await new Response(result.stream).json();
  if (!exact(record, ['id','secretHash','envelope']) || !hex(record.id) ||
      !hex(record.secretHash) || envelopeError(record.envelope)) fail(503);
  const etag = await storageTag(blob, path, observed);
  return {rev:revision(etag), etag, record};
}

async function sync(input, serviceKey, load = () => import('@vercel/blob')) {
  if (!hex(serviceKey)) fail(403);
  validate(input);
  // A single private object per production installation, outside inbox and MCP prefixes.
  const path = 'plans/' + hash('cove:plan:v1:' + serviceKey) + '.json';
  const blob = await load();
  const snapshot = await current(blob, path, input.action === 'read' ? input.rev : undefined);
  const {rev, record} = snapshot;
  if (input.action === 'read') {
    if (!rev) return {ok:true, rev:''};
    if (rev === input.rev) return {ok:true, rev, unchanged:true};
    return {ok:true, rev, envelope:record.envelope};
  }

  if (rev !== input.rev) fail(409);
  const secretHash = hash(input.secret);
  if (record && !equal(secretHash, record.secretHash)) fail(403);

  // A unique write ID keeps ETags distinct even when resending identical ciphertext.
  const next = {id:randomBytes(32).toString('hex'), secretHash, envelope:input.envelope};
  const options = {
    access:'private', contentType:'application/json', addRandomSuffix:false, cacheControlMaxAge:60,
    ...(record ? {allowOverwrite:true, ifMatch:snapshot.etag} : {allowOverwrite:false})
  };
  let saved;
  try {
    saved = await blob.put(path, JSON.stringify(next), options);
  } catch (error) {
    if (blob.BlobPreconditionFailedError && error instanceof blob.BlobPreconditionFailedError) fail(409);
    // A create collision may be a generic SDK error. Never retry an ambiguous write blindly.
    const latest = await current(blob, path);
    if (latest.record?.id === next.id) return {ok:true, rev:latest.rev};
    if (latest.rev !== rev) fail(409);
    fail(503);
  }
  return {ok:true, rev:revision(saved?.etag)};
}

module.exports = {sync, equal, maxRequestBytes, PlanError, storageTag};
