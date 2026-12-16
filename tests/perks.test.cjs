'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const code = fs.readFileSync(require.resolve('../api/perks.js'),'utf8');
const first = `<div><img alt="public image" src="https://example.invalid/"><p>Save <strong>12%</strong> off entry</p>
  <div><h4>Example &amp; Company</h4><p>An event for all</p><div>In person</div>
  <button>View More</button></div></div>`;
const second = `<div>Free entr&#233;e&#33;</div><img alt=""><H4><span>Jane&RSQUO;s Caf&#xE9;</span></H4>
  <p>Online and in person</p><a>View more</a>`;
const doc = body => new Response(body,{headers:{'content-type':'text/html; charset=utf-8'}});

function app(response = () => doc(first)) {
  const calls = [];
  const runtime = {module:{}, AbortSignal,TextDecoder,
    fetch: async (url,options) => {calls.push({url,options});return response();}};
  vm.runInNewContext(code,runtime);
  async function get(req={}) {
    const res = {
      headers:{},
      setHeader(k,v){this.headers[k]=v;},
      status(code){this.code=code;return this;},
      json(obj){this.body=JSON.parse(JSON.stringify(obj));}
    };
    await runtime.module.exports({method:'GET',url:'/api/perks',...req},res);
    return res;
  }
  return {calls,get};
}

test('public feed extracts bounded plain text, deduplicates cards and never copies client data',async()=>{
  const {calls,get}=app(()=>doc('<h4>Loading</h4>'+first+second+first));
  const r=await get({headers:{cookie:'do-not-copy',authorization:'do-not-copy'},body:'do-not-copy'});
  assert.equal(r.code,200);
  assert.equal(calls[0].url,'https://www.prestocard.ca/en/perks-offers/perks');
  assert.equal(calls[0].options.redirect,'error');
  assert.equal(calls[0].options.credentials,'omit');
  assert.equal(calls[0].options.method,'GET');
  assert.ok(calls[0].options.signal instanceof AbortSignal);
  assert.doesNotMatch(JSON.stringify(calls),/do-not-copy/);
  assert.deepEqual(r.body.offers,[
    {merchant:'Example & Company',offer:'Save 12% off entry',mode:'In person'},
    {merchant:'Jane’s Café',offer:'Free entrée!',mode:'Online or in person'}
  ]);
  assert.ok(Number.isFinite(Date.parse(r.body.asOf)));
  assert.match(r.headers['Vercel-CDN-Cache-Control'],/s-maxage=3600/);
});

test('never returns scripts, controls, links, unsafe encoded tags or implausible headings', async()=>{
  const invalid=['&lt;b&gt;','https://example.test/','javascript&#58;link','&#xD800;','X'.repeat(160),'Fake&#x202e;Name'];
  const markup = '<script>'+first+'</script><!--'+first+'--><style>'+first+'</style>'+
    '<noscript>'+first+'</noscript>'+invalid.map(v=>first.replace('Example &amp; Company',v)).join('')+
    first.replace('Save <strong>12%</strong> off entry','Nothing here')+second;
  const {get}=app(()=>doc(markup));
  const r=await get();
  assert.equal(r.body.offers.length,1);
  assert.equal(r.body.offers[0].merchant,'Jane’s Café');
});

test('unavailable source, malformed data and byte limits return a stable uncached fallback',async()=>{
  for(const respond of [()=>{throw Error('private provider error');},()=>doc('<p>Empty</p>'),
    ()=>doc('x'.repeat(4194305)+first),()=>new Response(first,{status:401}),
    ()=>new Response(first,{headers:{'content-type':'application/json'}}),
    ()=>new Response(first,{headers:{'content-type':'text/html','content-length':'8000000'}})]) {
    const {get}=app(respond);
    const r=await get();
    assert.equal(r.code,503);
    assert.equal(r.body.asOf,null);
    assert.deepEqual(r.body.offers,[]);
    assert.doesNotMatch(r.body.error,/private provider error/);
    assert.equal(r.headers['Cache-Control'],'no-store');
  }
});

test('rejects searches and other methods and coalesces concurrent public list requests',async()=>{
  const {calls,get}=app();
  assert.equal((await get({method:'POST'})).code,405);
  assert.equal((await get({url:'/api/perks?test'})).code,400);
  assert.equal(calls.length,0);
  const both=await Promise.all([get(),get()]);
  assert.equal(calls.length,1);
  assert.deepEqual(both.map(r=>r.code),[200,200]);
});
