'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const src = fs.readFileSync(require.resolve('../connector/api/mcp.js'),'utf8');
const token = 'cove_'+'a'.repeat(64);
const latest = '2026-07-28';
const call = (name,args) => ({jsonrpc:'2.0',id:'x',method:'tools/call',params:{name,arguments:args}});
const packet = {asOf:'2026-12-16',currency:'CAD',accounts:[{name:'TD Chequing',balance:null,transactions:[
  {date:'2026-12-15',amount:12.12,description:'Synthetic merchant',type:'purchase',status:'posted'}
]}]};
function fake() {
  const deliveries = [];
  const keys = [];
  const box = {};
  const backend = {
    async authorize(key) {
      keys.push(key);
      if (backend.down) throw Error('private detail');
      return key === token ? box : null;
    },
    async deliver(dest, value) {
      deliveries.push({dest,value});
      if (backend.fail) throw Object.assign(Error('private detail'),{code:backend.fail});
    }
  };
  const module = {};
  vm.runInNewContext(src,{module,Buffer,require(path) {assert.equal(path,'../mailbox.js'); return backend;}});
  const run = async (input,headers={},options={}) => {
    const req = {method:'POST',url:'/api/mcp',body:input,headers:{authorization:'Bearer '+token,'content-type':'application/json',...headers},...options};
    const response = {headers:{}};
    const res = {
      status(n) { response.status=n; return res; },
      setHeader(k,v) { response.headers[k.toLowerCase()]=v; },
      end() { response.end=true; },
      json(v) { response.body=JSON.parse(JSON.stringify(v)); }
    };
    await module.exports(req,res);
    assert.match(response.headers['cache-control'],/no-store/);
    assert.ok(!Object.hasOwn(response.headers,'access-control-allow-origin'));
    assert.doesNotMatch(JSON.stringify(response),/private detail|Synthetic merchant|cove_[a-f0-9]{64}/);
    return response;
  };
  return {run,deliveries,box,keys,backend};
}
test('only bearer-authenticated POSTs with safe origins and headers can reach tools',async()=>{
  const {run,deliveries,keys}=fake(),req=call('submit_daily_summary',packet);
  for(const [headers,status,options] of [
    [{origin:'https://attacker.invalid'},403],[{origin:'null'},403],[{origin:'https://grok.com.invalid'},403],
    [{authorization:'Basic '+token},401],[{authorization:'Bearer unknown'},401],[{authorization:undefined},401],
    [{'content-type':'text/plain'},415],[{'content-length':300000},413],
    [{},405,{method:'GET'}],[{},405,{method:'DELETE'}],[{},405,{method:'OPTIONS'}],[{},400,{url:'/api/mcp?bad'}]
  ]) assert.equal((await run(req,headers,options)).status,status);
  assert.equal(keys.length,0);
  assert.equal((await run(req,{authorization:'Bearer cove_'+'c'.repeat(64)})).status,401);
  assert.equal(deliveries.length,0);
});
test('stateless 2025 handshake identifies tools but permits no read or update methods', async()=>{
  const {run,deliveries}=fake();
  for (const protocolVersion of ['2025-03-26','2025-06-18','2025-11-25','unknown']) {
    const res=await run({jsonrpc:'2.0',id:0,method:'initialize',params:{protocolVersion}});
    assert.equal(res.status,200);
    assert.equal(res.body.id,0);
    assert.equal(res.body.result.protocolVersion,protocolVersion==='unknown'?'2025-11-25':protocolVersion);
    assert.deepEqual(res.body.result.capabilities,{tools:{}});
  }
  const ping=await run({jsonrpc:'2.0',id:'ping',method:'ping'});
  assert.deepEqual(ping.body.result,{});
  const list=await run({jsonrpc:'2.0',id:2,method:'tools/list'},{'mcp-protocol-version':'2025-06-18'});
  const tools=list.body.result.tools;
  assert.deepEqual(tools.map(t=>t.name),['test_connection','submit_daily_summary']);
  assert.ok(tools.every(t=>t.inputSchema.additionalProperties===false && !t.annotations.readOnlyHint));
  assert.equal(tools[1].inputSchema.properties.accounts.maxItems,16);
  for(const method of ['resources/read','tools/delete','inbox/pull'])
    assert.equal((await run({jsonrpc:'2.0',id:2,method})).body.error.code,-32601);
  assert.equal((await run(call('read',{}))).body.error.code,-32602);
  assert.equal(deliveries.length,0);
});
test('notifications, malformed arguments and oversized payloads never enqueue messages',async()=>{
  const {run,deliveries}=fake();
  const notice=await run({jsonrpc:'2.0',method:'notifications/initialized'});
  assert.equal(notice.status,202);
  assert.equal(notice.body,undefined);
  const req=call('submit_daily_summary',packet);
  for(const bad of [{...req,id:null},{...req,id:undefined},{...req,id:{}},{...req,jsonrpc:1},[req],null,'{',
    {...req,params:[]},{...req,error:{}},{...req,result:null}]) assert.equal((await run(bad)).status,400);
  for(const bad of [call('test_connection',packet),call('submit_daily_summary',null),call('test_connection',[])])
    assert.equal((await run(bad)).body.error.code,-32602);
  assert.equal((await run('x'.repeat(200000))).status,413);
  assert.equal(deliveries.length,0);
});
test('test receipts and raw report payloads are passed exactly once to the authenticated box',async()=>{
  const {run,deliveries,box}=fake();
  const a = await run(call('test_connection'),{origin:'https://grok.com'});
  const b = await run(JSON.stringify(call('submit_daily_summary',packet)),{origin:'https://www.grok.com'});
  const c = await run(Buffer.from(JSON.stringify(call('submit_daily_summary',packet))));
  for (const result of [a,b,c]) assert.equal(result.body.result.isError,false);
  assert.ok(deliveries.every(x=>x.dest===box));
  assert.deepEqual(structuredClone(deliveries.map(x=>x.value)),[null,packet,packet]);
});
test('modern protocol negotiates discovery and rejects metadata mismatches before submission',async()=>{
  const {run,deliveries}=fake();
  const _meta={'io.modelcontextprotocol/protocolVersion':latest,'io.modelcontextprotocol/clientInfo':{name:'client',version:'1'},'io.modelcontextprotocol/clientCapabilities':{}};
  const headers={'mcp-protocol-version':latest,'mcp-method':'server/discover'};
  const discovery=await run({jsonrpc:'2.0',id:1,method:'server/discover',params:{_meta}},headers);
  assert.ok(discovery.body.result.supportedVersions.includes(latest));
  assert.equal(discovery.body.result._meta['io.modelcontextprotocol/serverInfo'].name,'cove-inbox');
  const msg=call('submit_daily_summary',packet);
  msg.params._meta=_meta;
  assert.equal((await run(msg,{'mcp-protocol-version':'2035-12-31'})).body.error.code,-32022);
  for(const h of [{},headers,{...headers,'mcp-method':'tools/call','mcp-name':'test_connection'}])
    assert.equal((await run(msg,h)).body.error.code,-32020);
  assert.equal(deliveries.length,0);
  const delivered=await run(msg,{...headers,'mcp-method':'tools/call','mcp-name':'submit_daily_summary'});
  assert.equal(delivered.body.result.resultType,'complete');
  assert.equal(deliveries.length,1);
});
test('authentication and store errors fail closed and reveal no report or server details',async()=>{
  const {run,backend,deliveries}=fake();
  backend.down=true;
  assert.equal((await run(call('test_connection'))).status,503);
  assert.equal(deliveries.length,0);
  backend.down=false;
  for(const [code,msg] of [['INPUT',/Rejected/],['FULL',/full/],['INTERNAL',/could not/]]) {
    backend.fail=code;
    const r=await run(call('submit_daily_summary',packet));
    assert.equal(r.body.result.isError,true);
    assert.match(r.body.result.content[0].text,msg);
  }
});

