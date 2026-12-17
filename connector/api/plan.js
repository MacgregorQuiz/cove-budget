'use strict';

const {sync, equal, maxRequestBytes, PlanError} = require('../cloudplan.js');

module.exports = async function plan(req, res) {
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  const deny = status => res.status(status).json({ok:false});
  const headers = req.headers;
  const key = process.env.COVE_INBOX_SERVICE;
  if (process.env.VERCEL_ENV !== 'production' || headers.origin !== undefined ||
      !equal(key, headers['x-cove-service'])) return deny(403);
  if (req.method !== 'POST') return deny(405);
  if (req.url?.includes('?')) return deny(400);
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(headers['content-type'] || '')) return deny(415);
  if (Number(headers['content-length']) > maxRequestBytes) return deny(413);

  let body;
  try {
    body = req.body;
    if (Buffer.isBuffer(body)) body = body.toString('utf8');
    if (typeof body === 'string') {
      if (Buffer.byteLength(body) > maxRequestBytes) return deny(413);
      body = JSON.parse(body);
    }
  } catch { return deny(400); }
  try {
    const reply = await sync(body, key);
    return res.status(200).json(reply);
  } catch (error) {
    return deny(error instanceof PlanError ? error.status : 503);
  }
};
