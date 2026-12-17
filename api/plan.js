'use strict';

// Vercel Authentication must protect the entire production deployment, including /api.
// This single-user proxy cannot authenticate a person from an Origin or a request body.
const host = 'cove-budget.vercel.app';
const upstream = 'https://cove-daily-mtkboo.vercel.app/api/plan';
const maxEnvelopeBytes = 3_500_000;
const maxRequestBytes = maxEnvelopeBytes + 1024;
const hex = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const revision = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{0,256}$/.test(value);
const exact = (v, fields) => !!v && typeof v === 'object' && !Array.isArray(v) &&
  Object.keys(v).length === fields.length && fields.every(key => Object.hasOwn(v, key));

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
function requestError(input) {
  if (input?.action === 'read') {
    if (exact(input, ['action']) || (exact(input, ['action','rev']) && revision(input.rev))) return;
    return 400;
  }
  if (input?.action !== 'write' || !exact(input, ['action','rev','secret','envelope']) ||
      !revision(input.rev)) return 400;
  if (!hex(input.secret)) return 403;
  return envelopeError(input.envelope);
}

// Never forward storage metadata, authentication material or arbitrary upstream fields.
function reply(input, data) {
  if (data?.ok !== true || !revision(data.rev)) return;
  const {rev} = data;
  if (input.action === 'write') {
    if (rev && rev !== input.rev && exact(data, ['ok','rev'])) return {ok:true, rev};
  } else if (!rev) {
    if (exact(data, ['ok','rev'])) return {ok:true, rev:''};
  } else if (data.unchanged === true) {
    if (rev === input.rev && exact(data, ['ok','rev','unchanged'])) return {ok:true, rev, unchanged:true};
  } else if (exact(data, ['ok','rev','envelope']) && !envelopeError(data.envelope)) {
    return {ok:true, rev, envelope:data.envelope};
  }
}

module.exports = async function plan(req, res) {
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  const deny = status => res.status(status).json({ok:false});
  const headers = req.headers;
  if (req.method !== 'POST') return deny(405);
  if (headers.host !== host || headers.origin !== 'https://' + host || headers['x-cove-sync'] !== '1' ||
      (headers['sec-fetch-site'] !== undefined && headers['sec-fetch-site'] !== 'same-origin') ||
      req.url?.includes('?')) return deny(403);
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(headers['content-type'] || '')) return deny(415);
  if (Number(headers['content-length']) > maxRequestBytes) return deny(413);
  const key = process.env.COVE_INBOX_SERVICE;
  if (process.env.VERCEL_ENV !== 'production' || !hex(key)) return deny(503);

  let body;
  try {
    body = req.body;
    if (Buffer.isBuffer(body)) body = body.toString('utf8');
    if (typeof body === 'string') {
      if (Buffer.byteLength(body) > maxRequestBytes) return deny(413);
      body = JSON.parse(body);
    }
    const invalid = requestError(body);
    if (invalid) return deny(invalid);
  } catch { return deny(400); }
  try {
    const {action, rev, secret, envelope} = body;
    const response = await fetch(upstream, {
      method:'POST', redirect:'error', cache:'no-store', signal:AbortSignal.timeout(23000),
      headers:{'Content-Type':'application/json','X-Cove-Service':key},
      body:JSON.stringify(action === 'read' ? {action, rev} : {action, rev, secret, envelope})
    });
    if (response.status !== 200) return deny([400,403,409,413].includes(response.status) ? response.status : 503);
    const data = reply(body, await response.json());
    return data ? res.status(200).json(data) : deny(503);
  } catch { return deny(503); }
};
