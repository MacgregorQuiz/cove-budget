'use strict';

// Stateless Streamable HTTP. No account or report can be read from this endpoint.
const {authorize, deliver} = require('../mailbox.js');
const modern = '2026-07-28';
const legacy = ['2025-11-25', '2025-06-18', '2025-03-26'];
const versions = [modern, ...legacy];
const serverInfo = {name:'cove-inbox', version:'1.0.0'};
const capabilities = {tools:{}};
const instructions = 'Send only the requested daily CAD activity for TD and Amex. Never include credentials, account numbers, personal details or previous history. A confirmation means delivery to the inbox. It does not confirm posting to the budget.';
const calendar = {type:'string', format:'date', pattern:'^20[0-9]{2}-[0-9]{2}-[0-9]{2}$'};
const object = (properties, required = Object.keys(properties)) => ({type:'object', properties, required, additionalProperties:false});
const entry = object({
  date:{...calendar,description:'Transaction day on or up to 14 days before asOf. Only include new daily activity since connection.'},
  description:{type:'string',minLength:1,maxLength:120,description:'Merchant label only. Omit links, identifiers, account and personal details.',examples:['Coffee Shop']},
  amount:{type:'number',minimum:0.01,maximum:999999999.99,multipleOf:0.01,description:'Absolute positive CAD amount. Type determines direction.'},
  type:{type:'string',enum:['purchase','refund','payment','transfer','deposit'],description:'Use payment for a card payment credit, transfer for outgoing transfers and deposit for incoming funds.'},
  status:{type:'string',enum:['posted','pending']},
  flag:{type:'string',enum:['unusual','duplicate'],description:'If applicable. Include each actual entry once, even when also flagged.'}
}, ['date','description','amount','type','status']);
const account = object({
  name:{type:'string',minLength:2,maxLength:60,description:'Stable distinct TD, Amex or American Express alias with letters, spaces and hyphens. If necessary use a short numeric alias suffix of up to four digits. Omit real account numbers.',examples:['TD Chequing','Amex Cobalt']},
  balance:{type:['number','null'],minimum:-999999999.99,maximum:999999999.99,multipleOf:0.01,description:'Signed CAD balance. Positive for card debt or cash on deposit. Null when unavailable.'},
  transactions:{type:'array',items:entry,maxItems:200,description:'At most 200 transactions across this report. Use an empty array for no activity.'}
});
const annotations = {readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:false};
const tools = [
  {name:'test_connection',description:'Send a test receipt to your Cove inbox without account information. Run this before the first report.',inputSchema:object({}),annotations},
  {name:'submit_daily_summary',description:'Send today’s TD and Amex activity to your Cove inbox. Use Toronto dates. Send newly posted entries including earlier pending items. Never send account numbers, credentials or a historical backfill.',
    inputSchema:object({
      asOf:{...calendar,description:'Toronto reporting day, YYYY-MM-DD. Today or up to 31 days ago for delayed delivery.'},
      currency:{type:'string',enum:['CAD']},
      accounts:{type:'array',minItems:1,maxItems:16,items:account}
    }),annotations}
];
const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const maxBytes = 192 * 1024;

module.exports = async function mcp(req,res) {
  const h = req.headers;
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  const stop = status => res.status(status).end();
  if (h.origin !== undefined && !['https://grok.com','https://www.grok.com'].includes(h.origin)) return stop(403);
  if (req.method !== 'POST') {
    res.setHeader('Allow','POST');
    return stop(405);
  }
  if (req.url?.includes('?')) return stop(400);
  const denied = () => {
    res.setHeader('WWW-Authenticate','Bearer realm="Cove"');
    return stop(401);
  };
  const token = typeof h.authorization === 'string' && /^Bearer (cove_[a-f0-9]{64})$/.exec(h.authorization)?.[1];
  if (!token) return denied();
  if (!/^application\/json(?:\s*;|$)/i.test(h['content-type'] || '')) return stop(415);
  if (Number(h['content-length']) > maxBytes) return stop(413);
  let body;
  try {
    const raw = req.body;
    const json = Buffer.isBuffer(raw) ? raw.toString('utf8') : typeof raw === 'string' ? raw : JSON.stringify(raw);
    if (Buffer.byteLength(json) > maxBytes) return stop(413);
    body = typeof raw === 'string' || Buffer.isBuffer(raw) ? JSON.parse(json) : raw;
  } catch { return stop(400); }
  if (!isObject(body) || body.jsonrpc !== '2.0' || typeof body.method !== 'string' ||
      Object.hasOwn(body,'result') || Object.hasOwn(body,'error')) return stop(400);
  const {method,id,params = {}} = body;
  if (!isObject(params)) return stop(400);
  if (id !== undefined && !Number.isSafeInteger(id) && !(typeof id === 'string' && id.length <= 256)) return stop(400);
  let box;
  try { box = await authorize(token); } catch { return stop(503); }
  if (!box) return denied();
  const error = (code,message,status = 200,data) => res.status(status).json({jsonrpc:'2.0',id,error:{code,message,...(data ? {data} : {})}});
  const headerVersion = h['mcp-protocol-version'];
  const version = params._meta?.['io.modelcontextprotocol/protocolVersion'];
  const current = version === modern || headerVersion === modern;
  if ((headerVersion && !versions.includes(headerVersion)) || (version !== undefined && version !== modern)) {
    const requested = version ?? headerVersion;
    return error(-32022,'Unsupported protocol version',400,{supported:versions,requested:typeof requested === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(requested) ? requested : 'unknown'});
  }
  if (current && (version !== headerVersion || h['mcp-method'] !== method ||
      (method === 'tools/call' && (!params.name || h['mcp-name'] !== params.name)))) {
    return error(-32020,'Header mismatch',400);
  }
  // Never call a tool for a notification, even with a valid key.
  if (id === undefined) return stop(method.startsWith('notifications/') ? 202 : 400);
  const reply = result => res.status(200).json({jsonrpc:'2.0',id,result:current ? {
    resultType:'complete',_meta:{'io.modelcontextprotocol/serverInfo':serverInfo},...result
  } : result});
  if (method === 'initialize' && !current) {
    return reply({protocolVersion:legacy.includes(params.protocolVersion) ? params.protocolVersion : legacy[0],
      capabilities,serverInfo,instructions});
  }
  if (method === 'server/discover' && current) return reply({supportedVersions:versions,capabilities,instructions});
  if (method === 'ping') return reply({});
  if (method === 'tools/list') return reply({tools});
  if (method !== 'tools/call') return error(-32601,'Method not found',current ? 404 : 200);
  const {name,arguments:args = {}} = params;
  if (!tools.some(t => t.name === name) || !isObject(args)) return error(-32602,'Invalid tool name or arguments');
  const test = name === 'test_connection';
  if (test && Object.keys(args).length) return error(-32602,'The test takes no arguments');
  const receipt = (text,isError) => reply({content:[{type:'text',text}],isError});
  try {
    await deliver(box,test ? null : args);
  } catch (e) {
    if (e?.code === 'INPUT') return receipt('Rejected. Check CAD amounts, dates, account aliases and merchant labels. Omit all identifiers and extra fields.',true);
    if (e?.code === 'FULL') return receipt('Inbox full. Unlock Cove and check the inbox before trying again.',true);
    return receipt('Delivery could not be confirmed. Check Cove before retrying.',true);
  }
  return receipt(test ? 'Test sent. Unlock Cove to check its receipt.' : 'Report queued. Unlock Cove to sync and review.',false);
};

