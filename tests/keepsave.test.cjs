'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto').webcrypto;
require('../vault.js');

// Every launch is a new context. Only the browser's encrypted storage survives.
function launch(store, hash = '', fetch) {
  const elements = new Map();
  const events = new Map();
  function get(q) {
    if (!elements.has(q)) elements.set(q, {
      querySelector: get, querySelectorAll: () => [], scrollIntoView() {},
      addEventListener() {}, showModal() { this.open = true; }, close() { this.open = false; },
      get innerHTML() { return this.html || ''; },
      set innerHTML(value) {
        this.html = value;
        if (q === 'dialog') {
          elements.delete('form');
          elements.delete('.error');
        }
      }
    });
    return elements.get(q);
  }
  const location = { origin:fetch?.origin, hash, pathname: '/', search: '', reload() { this.reloaded = true; } };
  const context = vm.createContext({
    crypto, TextEncoder, TextDecoder, structuredClone, atob, btoa, fetch, AbortSignal,
    isSecureContext:!!fetch?.secure,
    clearTimeout() {}, setTimeout() {}, window: { scrollTo() {} },
    location, history: { replaceState(_, title, url) { location.hash = url.slice(url.indexOf('#')); } },
    document: { querySelector: get, addEventListener(name, callback) { events.set(name, callback); } },
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k,v) => store.set(k,v) },
    FormData: class { constructor(form) { return Object.entries(form.values); } }
  });
  const run = source => vm.runInContext(source, context);
  const read = name => fs.readFileSync(require.resolve('../' + name), 'utf8');
  for (const [,script] of read('index.html').matchAll(/<script defer src="([^"]+)"/g)) run(read(script));
  async function submit(values, expectError) {
    const form = get('form');
    const alert = get('.error');
    alert.textContent = '';
    form.values = values;
    await form.onsubmit({ preventDefault() {}, currentTarget: form });
    if (expectError) assert.match(alert.textContent, expectError);
    else assert.equal(alert.textContent, '');
  }
  const click = (act, val = '') => events.get('click')({ target: { closest: () => ({ dataset: { act, val } }) } });
  return { run, submit, click, dialog: get('dialog'), main: get('main'), location };
}

function plan(label) {
  return {
    salary: 0, rate: 70, bonus: 0, bonusRate: 50, bonusMonth: 12, cash: 0,
    budgets: { Dining: 100 }, rules: [], goals: [], events: [],
    transactions: [{ account: 'Card A', date: '2029-04-02', category: 'Dining', amount: 8.75, description: label }]
  };
}
const file = obj => {
  const raw = JSON.stringify(obj);
  return { size: Buffer.byteLength(raw), text: async () => raw };
};
const password = 'A synthetic password fixture';

test('a daily delivery is acknowledged only after the encrypted save succeeds and replay never doubles spending', async () => {
  const {publicEncrypt, constants, createCipheriv, randomBytes, createHash} = require('node:crypto');
  const encrypted = JSON.stringify(await Vault.seal(await Vault.create(password), plan('Original cafe')));
  const store = new Map([['cove-budget-v1', encrypted]]);
  let pair, pending=[], acks=0, pulls=0;
  const messages=[];
  async function fetch(url,options){
    assert.equal(url,'/api/daily');
    assert.equal(options.method,'POST');
    const b=JSON.parse(options.body);
    messages.push(b);
    if (b.action==='register') pair=b;
    else {
      assert.equal(b.box,pair.box);
      assert.equal(b.read,pair.read);
      if(b.action==='ack'){pending=pending.filter(x=>!b.ids.includes(x.id));acks++}
      if(b.action==='pull')pulls++;
    }
    return {ok:true,json:async()=>({ok:true,packets:pending,more:false})};
  }
  function packet(summary){
    const id=Date.now()+'-'+randomBytes(12).toString('hex');
    const key=randomBytes(32), iv=randomBytes(12);
    const cipher=createCipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(Buffer.from('cove:daily:1:'+pair.box+':'+id));
    const raw=JSON.stringify({sent:new Date().toISOString(),summary});
    const data=Buffer.concat([cipher.update(raw),cipher.final(),cipher.getAuthTag()]);
    const wrapped=publicEncrypt({key:Buffer.from(pair.publicKey,'base64'),format:'der',type:'spki',
      oaepHash:'sha256',padding:constants.RSA_PKCS1_OAEP_PADDING},key);
    return {id,data:data.toString('base64'),key:wrapped.toString('base64'),iv:iv.toString('base64')};
  }
  const initial=launch(store,'#inbox',fetch);
  await initial.submit({password});
  await initial.click('dailyConnect');
  assert.match(initial.main.innerHTML,/Copy header value/);
  const write=initial.run('state.daily.pair.write');
  const screen=initial.main.innerHTML;
  const draft=decodeURIComponent(screen.match(/href="grokbot:\/\/app\/v1\/prompt\?text=([^"]+)"/)[1]);
  assert.ok(draft.length<=1000);
  assert.match(draft,/https:\/\/cove-daily-mtkboo\.vercel\.app\/api\/mcp/);
  assert.match(draft,/test_connection.*submit_daily_summary/);
  assert.match(screen,/Copy setup message/);
  assert.match(screen,/Set up manually/);
  for (const value of [write,pair.box,pair.read,initial.run('state.daily.pair.privateKey'),'Original cafe',password]) {
    assert.ok(!screen.includes(value)&&!draft.includes(value));
  }
  await initial.click('dailyCopy','setup');
  assert.ok(initial.dialog.innerHTML.includes(draft));
  initial.dialog.close();
  assert.equal(createHash('sha256').update('cove_'+write).digest('hex'),pair.box);
  const today=initial.run('today');
  const activity={asOf:today,currency:'CAD',accounts:[{name:'Amex Cobalt',balance:870.34,
   transactions:[{date:today,type:'purchase',status:'posted',description:'No Frills',amount:22.50},
     {date:today,type:'purchase',status:'posted',description:'Retailer',amount:160.00}]}]};
  pending=[packet(null),packet(activity)];
  await initial.click('dailyCheck');
  assert.equal(pending.length,1);
  assert.equal(acks,1);
  assert.match(initial.main.innerHTML,/Match accounts/);
  await initial.click('dailyMap');
  await initial.submit({account0:'0'});
  assert.equal(initial.run('state.transactions.length'),2);
  assert.equal(initial.run('state.inbox.held.length'),1);
  assert.equal(pending.length,0);
  assert.equal(acks,2);
  assert.ok(!JSON.stringify(messages).includes(write));
  for (const raw of store.values()) {
    assert.ok(!raw.includes(write));
    assert.doesNotMatch(raw,/No Frills|Amex Cobalt|Retailer|Original cafe/);
  }
  const retry=packet(activity);
  await assert.rejects(()=>initial.run(`Daily.openPacket(state.daily.pair,${JSON.stringify({...retry,id:retry.id+'b'})})`));
  pending=[retry];
  const originalSet=store.set;
  store.set=()=>{throw Error('Synthetic storage failure')};
  await initial.click('dailyCheck');
  assert.equal(initial.run('failedSave'),true);
  assert.equal(acks,2);
  assert.equal(pending.length,1);
  store.set=originalSet;
  const reopened=launch(store,'#inbox',fetch);
  const old=pulls;
  await reopened.submit({password});
  for(let i=0;i<200 && pending.length;i++)await new Promise(r=>setTimeout(r,10));
  assert.ok(pulls>old);
  assert.equal(pending.length,0);
  assert.equal(acks,3);
  assert.equal(reopened.run('state.transactions.length'),2);
  assert.equal(reopened.run('state.inbox.balances[0].balance'),870.34);
  assert.equal(reopened.run('state.inbox.held.length'),1);
  assert.equal(reopened.run('state.transactions[1].account'),'Card A');
});

test('guardrails, annual funds and linked payments survive encrypted reopen and can be removed',async()=>{
  const encrypted=JSON.stringify(await Vault.seal(await Vault.create(password),plan('Cafe')));
  const store=new Map([['cove-budget-v1',encrypted]]);
  const tab=launch(store,'#guardrails');
  await tab.submit({password});
  assert.match(tab.main.innerHTML,/Spending guardrails/);
  await tab.click('guardrailsExample');
  await tab.submit({useDining:'on',useSocial:'on',limit:'400',warn:'80',pause:'Shopping'});
  await tab.click('fundsEdit');
  await tab.submit({name:'Example premium',amount:'1200',saved:'1100',due:tab.run('current')});
  const id=tab.run('state.funds[0].id');
  await tab.click('add');
  await tab.submit({description:'Example payment',account:'Test',date:tab.run('today'),amount:'1200',category:'Bills',direction:'1',fundId:id});
  await tab.click('lock');
  assert.equal(tab.run('failedSave'),false);
  for(const raw of store.values())assert.doesNotMatch(raw,/Example premium|Example payment|Shopping/);
  const fresh=launch(store,'#funds');
  await fresh.submit({password});
  assert.match(fresh.main.innerHTML,/Example premium/);
  assert.equal(fresh.run('state.guardrails[0].categories.length'),2);
  assert.equal(fresh.run('state.transactions[1].fundId'),id);
  assert.equal(fresh.run('forecastRuns(1).plan[0].funds'),100);
  await fresh.click('fundsEdit',id);
  await fresh.submit({name:'Example premium',amount:'1200',saved:'0',due:fresh.run('add(current,12)')},/payment is linked/);
  await fresh.click('fundsRemove',id);
  await fresh.submit({});
  await fresh.click('guardrailsRemove',fresh.run('state.guardrails[0].id'));
  await fresh.submit({});
  await fresh.run('queued');
  assert.equal(fresh.run('state.funds.length+state.guardrails.length'),0);
  assert.equal(fresh.run('state.transactions[1].fundId'),undefined);
  assert.equal(fresh.run('state.transactions[1].amount'),1200);
});

test('bill reconciliation, cash assumptions and frozen forecasts survive encrypted reopen',async()=>{
  const raw=JSON.stringify(await Vault.seal(await Vault.create(password),plan('Cafe')));
  const store=new Map([['cove-budget-v1',raw]]);
  const tab=launch(store);
  await tab.submit({password});
  tab.run(`state.transactions[0].date=today;
    state.payday={cash:400,buffer:50,cadence:14,asOf:today,next:add(current,1)+'-01',
      commitments:[{kind:'bill',name:'Cafe',amount:8.75,due:today,monthly:+today.slice(-2)}]};render()`);
  assert.match(tab.main.innerHTML,/Check unpaid bills/);
  await tab.click('flowReview');
  await tab.click('flowMatch','0');
  await tab.submit({cash:'391.25'});
  assert.equal(tab.run('state.transactions[0].billMatched'),true);
  assert.equal(tab.run('state.payday.commitments[0].due.slice(0,7)===add(current,1)'),true);
  await tab.click('flowSetup');
  await tab.submit({pay:'1100',daily:'20'});
  await tab.click('flowScore');
  assert.match(tab.main.innerHTML,/Forecast accuracy/);
  await tab.click('flowSave',tab.run('add(current,1)'));
  await tab.submit({});
  await tab.click('lock');
  const fresh=launch(store);
  await fresh.submit({password});
  assert.equal(fresh.run('state.budgets.Dining=500;state.flow.history[0].spend'),100);
  assert.equal(fresh.run('Cashflow.calendar(state,today).length'),90);
  assert.equal(fresh.run('Cashflow.matches(state,today).length'),0);
  assert.equal(fresh.run('state.payday.cash'),391.25);
});

test('saved offers, layout and savings survive encrypted reopen without changing spending', async () => {
  const original = plan('Synthetic cafe');
  const encrypted = JSON.stringify(await Vault.seal(await Vault.create(password), original));
  const store = new Map([['cove-budget-v1', encrypted]]);
  const tab = launch(store, '#deals');
  await tab.submit({ password });
  assert.match(tab.main.innerHTML, /Deal finder/);
  // Plan validation generates new UI row IDs on every unlock.
  const ledger = app => app.run('JSON.stringify(state.transactions.map(({id,...row}) => row))');
  const tx = ledger(tab);
  await tab.click('dealPin', 'amazon');
  await tab.click('dealLog');
  await tab.submit({ name:'Test promo', date:tab.run('today'), amount:'4.27' });
  await tab.click('deskEdit');
  await tab.submit({first:'recent', focus:'on', recent:'on', offers:'on', progress:'on', rewards:'on',
    cash:'on', planning:'on', changes:'on'});
  await tab.click('lock');
  assert.equal(tab.run('failedSave'), false);
  for (const raw of store.values()) assert.doesNotMatch(raw, /Test promo|Synthetic cafe|amazon|password fixture/);
  const fresh = launch(store, '#deals');
  await fresh.submit({ password });
  assert.equal(ledger(fresh), tx);
  assert.equal(fresh.run('state.budgets.Dining'), 100);
  assert.equal(fresh.run('state.deals.history[0].cents'), 427);
  assert.equal(fresh.run('state.deals.first'), 'recent');
  assert.equal(fresh.run('state.deals.hidden[0]'), 'checks');
  assert.match(fresh.main.innerHTML, /Saved \(1\)/);
  await fresh.click('dealTab', 'pinned');
  assert.match(fresh.main.innerHTML, /Unsave Amazon Canada/);
  await fresh.click('dealJournal');
  assert.match(fresh.dialog.innerHTML, /Test promo/);
});

test('keep upgrades an imported plan with the original password, autosaves, reopens and preserves the prior plan', async () => {
  const legacy = JSON.stringify(await Vault.seal(await Vault.create(password), plan('Earlier merchant')));
  const store = new Map([['cove-budget-v1', legacy]]);
  const setup = launch(store, '#keep');
  assert.match(setup.dialog.innerHTML, /Open plan file/);
  const checked = plan('Checked merchant');
  checked.rewards = { promo: 3.75, accounts: [{ name: 'Card A', id: 'amex' }] };
  await setup.submit({ file: file(checked) });
  assert.match(setup.dialog.innerHTML, /Current Fiorino password/);
  assert.equal(setup.run('handle'), null);
  await setup.submit({ password: 'A different passphrase' }, /password/i);
  assert.equal(setup.run('PlanStore.read()'), legacy);
  assert.equal(setup.run('PlanStore.previous()'), null);
  await setup.submit({ password });
  assert.equal(setup.dialog.open, false);
  assert.equal(setup.location.hash, '#rewards');
  assert.equal(setup.run('page'), 'Rewards');
  assert.equal(setup.run('PlanStore.previous()'), legacy);
  assert.notEqual(setup.run('PlanStore.read()'), legacy);
  assert.equal(setup.run('activeRaw === PlanStore.read()'), true);

  const tab = launch(store);
  assert.match(tab.dialog.innerHTML, /Unlock your plan/);
  assert.doesNotMatch(tab.dialog.innerHTML, /type="file"/);
  assert.equal(tab.run('state.transactions.length'), 0);
  await tab.submit({ password });
  assert.equal(tab.run('state.transactions[0].description'), 'Checked merchant');
  assert.match(tab.main.innerHTML, /data-act="auditOpen"/);
  assert.doesNotMatch(tab.main.innerHTML, /open for this session/);
  for (const amount of ['200', '321.45']) {
    await tab.click('budgets');
    assert.match(tab.dialog.innerHTML, /Monthly spending limits/);
    await tab.submit({ ...JSON.parse(tab.run('JSON.stringify(state.budgets)')), Dining: amount });
  }
  await tab.click('lock');
  assert.equal(tab.location.reloaded, true);
  assert.equal(tab.run('failedSave'), false);
  assert.equal(tab.run('pendingSaves'), 0);
  for (const value of store.values()) assert.doesNotMatch(value, /Earlier merchant|Checked merchant|password fixture|"Dining"|"transactions"/);

  const reopened = launch(store);
  await reopened.submit({ password });
  assert.equal(reopened.run('state.budgets.Dining'), 321.45);
  assert.equal(reopened.run('state.rewards.promo'), 3.75);
  assert.equal(reopened.run('state.rewards.accounts[0].id'), 'amex');
  assert.equal(reopened.run('state.transactions[0].description'), 'Checked merchant');
  const current = reopened.run('PlanStore.read()');
  await reopened.click('plan');
  assert.match(reopened.dialog.innerHTML, /data-act="previous"/);
  await reopened.click('previous');
  assert.match(reopened.dialog.innerHTML, /Open encrypted backup/);
  await reopened.submit({ password });
  assert.equal(reopened.run('state.transactions[0].description'), 'Earlier merchant');
  assert.equal(reopened.run('state.budgets.Dining'), 100);
  assert.equal(reopened.run('handle'), null);
  assert.equal(reopened.run('PlanStore.read()'), current);
  assert.equal(reopened.run('PlanStore.previous()'), legacy);
});

test('new save requires matching passwords, and a stale window cannot overwrite a fresh edit', async () => {
  const store = new Map();
  const first = launch(store, '#keep');
  await first.submit({ file: file(plan('First merchant')) });
  assert.match(first.dialog.innerHTML, /name="confirm"/);
  await first.submit({ password, confirm: 'This differs' }, /match/i);
  assert.equal(store.size, 0);
  await first.submit({ password, confirm: password });
  const second = launch(store);
  await second.submit({ password });
  await first.click('budgets');
  await first.submit({ ...JSON.parse(first.run('JSON.stringify(state.budgets)')), Dining: '225' });
  await first.run('queued');
  const latest = first.run('PlanStore.read()');
  await second.click('budgets');
  await second.submit({ ...JSON.parse(second.run('JSON.stringify(state.budgets)')), Dining: '300' });
  await second.click('lock');
  assert.equal(second.run('failedSave'), true);
  assert.equal(second.run('pendingSaves'), 0);
  assert.equal(second.run('PlanStore.read()'), latest);
  assert.equal(second.run('state.budgets.Dining'), 300);
  assert.match(second.dialog.innerHTML, /Export encrypted backup/);
  assert.ok(!second.location.reloaded);
  assert.equal((await Vault.open(JSON.parse(latest), password)).data.budgets.Dining, 225);
});

test('the spending check-in opens from an encrypted plan without writing trial purchases',async()=>{
  const sample=plan('First');
  sample.budgets.Shopping=80;
  sample.transactions=[
    {account:'First',category:'Shopping',amount:65,date:'2032-03-10',description:'Sample'},
    {account:'First',category:'Dining',amount:9,date:'2032-03-13',description:'<Cafe>'},
    {account:'First',category:'Dining',amount:5,date:'2032-02-04',description:'<Cafe>'},
    {account:'Second',category:'Dining',amount:15,date:'2032-02-15',description:'<Cafe>'},
    {account:'First',category:'Shopping',amount:99,date:'2032-03-21',description:'Future'}
  ];
  const encrypted=JSON.stringify(await Vault.seal(await Vault.create(password),sample));
  const store=new Map([['cove-budget-v1',encrypted]]);
  const {run,click,submit,main,dialog}=launch(store,'#checkin');
  run("today='2032-03-16';month=current='2032-03'");
  await submit({password});
  const original=run('JSON.stringify(state)');
  assert.match(main.innerHTML,/1 of 2 accounts/);
  assert.match(main.innerHTML,/Shopping · \$15.00 left/);
  assert.match(main.innerHTML,/through day 13/);
  await click('ciWatch');
  assert.match(dialog.innerHTML,/81% used/);
  await click('ciTry');
  await click('ciPrice','25');
  assert.match(run("$('#ciResult').innerHTML"),/\$10.00 over/);
  assert.match(run("$('#ciResult').innerHTML"),/\$81.00 left/);
  run("$('#ciCategory').value='Dining';$('#ciCategory').onchange()");
  assert.match(run("$('#ciResult').innerHTML"),/\$66.00 left/);
  await click('close');
  await click('ciLittle','10');
  assert.match(dialog.innerHTML,/&lt;Cafe&gt;/i);
  assert.doesNotMatch(dialog.innerHTML,/<Cafe>/i);
  assert.match(dialog.innerHTML,/\$4.00 above the \$5.00 average/);
  await click('detail','Dining');
  assert.match(main.innerHTML,/Larger purchases raised recorded spending by \$4.00/);
  assert.match(run("Questions.answer('Why was Dining higher?')"),/\+\$4.00 from purchase size/);
  assert.equal(run('JSON.stringify(state)'),original);
  assert.equal(run('PlanStore.read()'),encrypted);
  await click('nav','Overview');
  await click('hide');
  assert.doesNotMatch(main.innerHTML,/ciStrip/);
});

// Two isolated devices against a single conditional-write service.
function cloudService(){
 let env,rev='',secret,seq=0;
 const service=async(url,req)=>{
  assert.equal(url,'/api/plan');
  assert.equal(req.headers['X-Cove-Sync'],'1');
  assert.equal(req.redirect,'error');
  assert(!req.body.includes('Sample card purchase')&&!req.body.includes(password));
  if(service.offline)throw Error('Offline');
  const body=JSON.parse(req.body);
  const ok=data=>({ok:true,json:async()=>structuredClone({ok:true,...data})});
  if(body.action==='read'){
   if(!rev)return ok({rev:''});
   return body.rev===rev?ok({rev,unchanged:true}):ok({rev,envelope:env});
  }
  if(body.rev!==rev)return {ok:false,status:409};
  if(secret)assert.equal(body.secret,secret);
  secret=body.secret;
  env=body.envelope;
  rev='r'+(++seq);
  if(service.drop){service.drop=false;throw Error('Lost reply')}
  if(service.hold)await service.hold;
  return ok({rev});
 };
 service.read=async()=> (await Vault.open(env,password)).data;
 service.count=()=>seq;
 service.origin='https://cove-budget.vercel.app';
 return service;
}
async function devices(){
 const service=cloudService();
 const original=JSON.stringify(await Vault.seal(await Vault.create(password),plan('Sample card purchase')));
 const desktopStore=new Map([['cove-budget-v1',original]]);
 const phoneStore=new Map();
 const desktop=launch(desktopStore,'',service);
 await desktop.submit({password});
 await desktop.click('cloudMenu');
 assert.match(desktop.dialog.innerHTML,/Start sync/);
 await desktop.submit({});
 assert.equal(desktop.run('DeviceSync.linked() && DeviceSync.ready()'),true);
 const phone=launch(phoneStore,'#sync',service);
 assert.match(phone.dialog.innerHTML,/Open synced plan/);
 await phone.submit({password:'Wrong unlock phrase'},/password/);
 assert.equal(phoneStore.size,0);
 await phone.submit({password});
 assert.equal(await phone.run('DeviceSync.flush()'),true);
 assert.equal(phone.run('state.transactions.length'),1);
 return {service,phone,desktop,desktopStore,phoneStore};
}
async function edit(browser,cat,n){
 browser.run('state.budgets['+JSON.stringify(cat)+']='+n+';save()');
 await browser.run('queued');
}
test('a fresh mobile browser discovers the private plan, sets a PIN once and reopens using six digits',async()=>{
 const {service}=await devices();
 const pin='036915',store=new Map();
 let registration;
 const fetch=async(url,options)=>{
  if(url==='/api/plan')return service(url,options);
  if(url!=='/api/bridge')return {ok:false,status:404};
  assert.equal(options.headers['X-Cove-Bridge'],'1');
  assert.equal(options.redirect,'error');
  const b=JSON.parse(options.body);
  assert.ok(!('pin' in b||'password' in b));
  const ok=v=>({ok:true,json:async()=>({ok:true,...v})});
  if(b.action==='status')return ok({exists:true,pin:!!registration});
  if(b.action==='enroll'){registration=b;return ok({})}
  if(b.action==='reports')return ok({checked:'',reports:[]});
  if(b.action==='unlock'&&registration?.proof===b.proof)return ok({wrapped:registration.wrapped});
  return {ok:false,status:401,json:async()=>({ok:false})};
 };
 fetch.origin=service.origin;fetch.secure=true;
 const boot=async(map,hash='')=>{
  const client=launch(map,hash,fetch);
  await new Promise(resolve=>setImmediate(resolve));
  return client;
 };
 const first=await boot(store);
 assert.match(first.dialog.innerHTML,/Set your passcode/);
 await first.submit({password,pin,confirm:'1234'},/don’t match/);
 assert.equal(store.size,0);
 await first.submit({password,pin,confirm:pin});
 assert.equal(first.run('state.transactions.length'),1);
 assert.equal(first.run('DeviceSync.ready() && DeviceSync.linked()'),true);
 const other=new Map();
 const phone=await boot(other,'#sync');
 assert.match(phone.dialog.innerHTML,/Unlock Fiorino/);
 assert.match(phone.dialog.innerHTML,/inputmode="numeric"/);
 assert.doesNotMatch(phone.dialog.innerHTML,/name="password"/);
 await phone.submit({pin:'000001'},/Incorrect passcode/);
 assert.equal(other.size,0);
 await phone.submit({pin});
 assert.equal(phone.run('state.transactions[0].description'),'Sample card purchase');
 assert.equal(phone.run('DeviceSync.ready()'),true);
 await edit(phone,'Dining',71);
 await phone.run('DeviceSync.flush()');
 const restart=await boot(store);
 await restart.submit({pin});
 assert.equal(restart.run('state.budgets.Dining'),71);
 assert.equal(restart.run('DeviceSync.trusted()'),false);
});
test('two devices sync edits, resolve lost responses and retry offline saves after restart',async()=>{
 const {desktop,phone,service,phoneStore}=await devices();
 await edit(phone,'Dining',122);
 service.drop=true;
 assert.equal(await phone.run('DeviceSync.flush()'),false);
 assert.equal(await phone.run('DeviceSync.flush()'),true);
 assert.equal(service.count(),2);
 assert.equal(await desktop.run('DeviceSync.flush()'),true);
 assert.equal(desktop.run('state.budgets.Dining'),122);
 service.offline=true;
 await edit(phone,'Social',495);
 assert.equal(await phone.run('DeviceSync.confirmDelivery()'),false);
 assert.equal(phone.run('PlanStore.revision().dirty'),true);
 for(const raw of phoneStore.values())assert.doesNotMatch(raw,/Sample card purchase|_syncKey|Social|password fixture/);
 service.offline=false;
 const reloaded=launch(phoneStore,'',service);
 await reloaded.submit({password});
 assert.equal(await reloaded.run('DeviceSync.flush()'),true);
 assert.equal((await service.read()).budgets.Social,495);
 assert.equal(reloaded.run('PlanStore.revision().dirty'),false);
});
test('different budget edits merge automatically and a same-category conflict preserves the rejected local version',async()=>{
 const {desktop,phone,service}=await devices();
 await edit(desktop,'Dining',130);
 await edit(phone,'Social',250);
 await desktop.run('DeviceSync.flush()');
 assert.equal(await phone.run('DeviceSync.flush()'),true);
 assert.equal((await service.read()).budgets.Dining,130);
 assert.equal((await service.read()).budgets.Social,250);
 await desktop.run('DeviceSync.flush()');
 await edit(desktop,'Dining',193);
 await edit(phone,'Dining',112);
 await desktop.run('DeviceSync.flush()');
 assert.equal(await phone.run('DeviceSync.flush()'),false);
 assert.equal(await phone.run('DeviceSync.confirmDelivery()'),false);
 await phone.click('cloudMenu');
 assert.match(phone.dialog.innerHTML,/Two devices changed/);
 await phone.click('cloudOther');
 assert.equal(phone.run('state.budgets.Dining'),193);
 assert.equal((await Vault.open(JSON.parse(phone.run('PlanStore.previous()')),password)).data.budgets.Dining,112);
 assert.equal(await phone.run('DeviceSync.confirmDelivery()'),true);
});
test('edits arriving during upload survive and remote updates wait for open forms',async()=>{
 const {desktop,phone,service}=await devices();
 let release;
 service.hold=new Promise(resolve=>{release=resolve});
 await edit(phone,'Dining',222);
 const sent=phone.run('DeviceSync.flush()');
 await new Promise(r=>setImmediate(r));
 await edit(phone,'Social',101);
 service.hold=null;release();
 assert.equal(await sent,true);
 assert.equal((await service.read()).budgets.Social,101);
 await desktop.click('budgets');
 assert.equal(await desktop.run('DeviceSync.flush()'),false);
 assert.equal(desktop.run('state.budgets.Dining'),100);
 await desktop.click('close');
 assert.equal(await desktop.run('DeviceSync.flush()'),true);
 assert.equal(desktop.run('state.budgets.Dining'),222);
});
test('linking a phone with a local plan requires confirmation and preserves the old encrypted copy',async()=>{
 const {service}=await devices();
 const old=JSON.stringify(await Vault.seal(await Vault.create(password),plan('Personal phone record')));
 const store=new Map([['cove-budget-v1',old]]);
 const phone=launch(store,'',service);
 await phone.click('close');await phone.click('cloudJoin');
 await phone.submit({password},/Confirm/);
 assert.equal(phone.run('PlanStore.read()'),old);
 await phone.submit({password,replace:'on'});
 assert.equal(phone.run('PlanStore.previous()'),old);
 assert.equal(phone.run('state.transactions[0].description'),'Sample card purchase');
});
test('quick access resumes an encrypted synced plan and lock forgets the key',async()=>{
 const {service,phoneStore}=await devices();
 const phone=launch(phoneStore,'',service);
 phone.run('globalThis.indexedDB={};globalThis.fakeKey=null;globalThis.Trusted={read:async()=>fakeKey,remember:async h=>{fakeKey=structuredClone(h)},forget:async()=>{fakeKey=null}}');
 await phone.submit({password,trust:'on'});
 assert.equal(phone.run('DeviceSync.trusted() && !fakeKey.key.extractable'),true);
 phone.run('handle=null;demo=true;activeRaw=null;state=blank();DeviceSync.start(null,false);render()');
 await phone.run('DeviceSync.boot()');
 assert.equal(phone.run('state.transactions.length'),1);
 assert.equal(phone.run('DeviceSync.trusted()'),true);
 assert.equal(phone.dialog.open,false);
 await phone.click('lock');
 assert.equal(phone.run('fakeKey'),null);
 assert.equal(phone.location.reloaded,true);
});

test('the setup shortcut initializes from the desktop and joins from the second device',async()=>{
 const service=cloudService();
 const env=await Vault.seal(await Vault.create(password),plan('Sample card purchase'));
 const desktop=launch(new Map([['cove-budget-v1',JSON.stringify(env)]]),'#sync',service);
 await new Promise(done=>setImmediate(done));
 assert.match(desktop.dialog.innerHTML,/Unlock your plan/);
 assert.match(desktop.dialog.innerHTML,/name="trust" checked/);
 await desktop.submit({password});
 assert.match(desktop.dialog.innerHTML,/Start sync/);
 assert.equal(service.count(),0);
 await desktop.submit({});
 assert.equal(service.count(),1);
 assert.equal(desktop.run('DeviceSync.ready()'),true);
 const phone=launch(new Map(),'#sync',service);
 assert.match(phone.dialog.innerHTML,/Open synced plan/);
 await phone.submit({password});
 assert.equal(phone.run('state.transactions[0].description'),'Sample card purchase');
 assert.equal(await phone.run('DeviceSync.flush()'),true);
 assert.equal(service.count(),1);
});

test('a failed cloud save leaves the nightly report queued and both devices receive one copy on recovery',async()=>{
  const shared=cloudService();
  const {publicEncrypt, constants, createCipheriv, randomBytes, createHash} = require('node:crypto');
  const encrypted = JSON.stringify(await Vault.seal(await Vault.create(password), plan('Original cafe')));
  const store = new Map([['cove-budget-v1', encrypted]]);
  let pair, pending=[], acks=0, pulls=0;
  const messages=[];
  async function fetch(url,options){
    if (url==='/api/plan')return shared(url,options);
    assert.equal(url,'/api/daily');
    assert.equal(options.method,'POST');
    const b=JSON.parse(options.body);
    messages.push(b);
    if (b.action==='register') pair=b;
    else {
      assert.equal(b.box,pair.box);
      assert.equal(b.read,pair.read);
      if(b.action==='ack'){pending=pending.filter(x=>!b.ids.includes(x.id));acks++}
      if(b.action==='pull')pulls++;
    }
    return {ok:true,json:async()=>({ok:true,packets:pending,more:false})};
  }
  function packet(summary){
    const id=Date.now()+'-'+randomBytes(12).toString('hex');
    const key=randomBytes(32), iv=randomBytes(12);
    const cipher=createCipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(Buffer.from('cove:daily:1:'+pair.box+':'+id));
    const raw=JSON.stringify({sent:new Date().toISOString(),summary});
    const data=Buffer.concat([cipher.update(raw),cipher.final(),cipher.getAuthTag()]);
    const wrapped=publicEncrypt({key:Buffer.from(pair.publicKey,'base64'),format:'der',type:'spki',
      oaepHash:'sha256',padding:constants.RSA_PKCS1_OAEP_PADDING},key);
    return {id,data:data.toString('base64'),key:wrapped.toString('base64'),iv:iv.toString('base64')};
  }

  fetch.origin=shared.origin;
  const computer=launch(store,'#inbox',fetch);
  await computer.submit({password});
  await computer.click('cloudMenu');
  await computer.submit({});
  await computer.click('dailyConnect');
  await computer.run('queued');
  assert.equal(await computer.run('DeviceSync.flush()'),true);
  const today=computer.run('today');
  computer.run("state.inbox.aliases=[{name:'TD Chequing',account:'Card A'}];save()");
  await computer.run('queued');
  assert.equal(await computer.run('DeviceSync.flush()'),true);
  pending=[packet({asOf:today,currency:'CAD',accounts:[{name:'TD Chequing',balance:400,
    transactions:[{date:today,type:'purchase',status:'posted',description:'No Frills',amount:22.50}]}]})];
  shared.offline=true;
  await computer.click('dailyCheck');
  assert.equal(acks,0);
  assert.equal(pending.length,1);
  assert.equal(computer.run('state.transactions.length'),2);
  shared.offline=false;
  assert.equal(await computer.run('DeviceSync.flush()'),true);
  await computer.click('dailyCheck');
  assert.equal(acks,1);
  assert.equal(pending.length,0);
  const mobile=launch(new Map(),'#sync',fetch);
  await mobile.submit({password});
  assert.equal(await mobile.run('DeviceSync.flush()'),true);
  assert.equal(mobile.run('state.transactions.length'),2);
  assert.equal(mobile.run('state.inbox.balances[0].balance'),400);
  assert.equal((await shared.read()).transactions.length,2);
});

test('Gmail batch syncs once between devices, survives a retry and respects removal',async()=>{
 const service=cloudService();
 const delivery={ok:true,checked:'2026-02-01T00:00:00.000Z',orders:[
   ['2026-01-03','1111111111111111',3000,[['Table lamp',1,3000]]],
   ['2026-01-03','1111111111111111',1000,[['Cable',1,1000]]]
 ]};
 const fetch=Object.assign(async(url,req)=>{
  if(url!=='/api/receipts')return service(url,req);
  assert.equal(req.headers['X-Cove-Receipts'],'1');
  assert.equal(Object.keys(JSON.parse(req.body)).join(),'secret');
  assert.equal(req.redirect,'error');
  return {ok:true,json:async()=>structuredClone(delivery)};
 },{origin:service.origin});
 const legacy=plan('Amazon');legacy.transactions[0].amount=30;legacy.transactions[0].date='2026-01-03';
 const data=JSON.stringify(await Vault.seal(await Vault.create(password),legacy));
 const local=new Map([['cove-budget-v1',data]]);
 const d=launch(local,'#receipts',fetch);
 await d.submit({password});
 await d.click('cloudMenu');await d.submit({});
 await d.click('receiptMailCheck');
 assert.equal(d.run('state.receipts.length'),2);
 assert.equal((await service.read()).receipts.length,2);
 assert.equal((await service.read()).transactions.length,1);
 assert.equal(d.run('Receipts.link(state.transactions,state.receipts).size'),1);
 const phone=launch(new Map(),'#sync',fetch);
 await phone.submit({password});
 await phone.run('DeviceSync.flush()');
 assert.equal(phone.run('state.receipts.length'),2);
 await d.click('receiptsRemove','1');await d.submit({});await d.run('queued');await d.run('DeviceSync.flush()');
 delivery.checked='2026-02-02T00:00:00.000Z';await d.click('receiptMailCheck');
 assert.equal(d.run('state.receipts.length'),1);
 assert.equal((await service.read()).receipts.length,1);
 await phone.run('DeviceSync.flush()');
 assert.equal(phone.run('state.receipts.length'),1);
 assert.doesNotMatch(local.get('cove-budget-v1'),/Table lamp|Cable/);
 const reload=launch(local,'#receipts',fetch);
 delivery.orders.push(['2026-02-09','2222222222222222',2000,[['New item',1,2000]]]);
 delivery.checked='2026-02-09T00:00:00.000Z';
 await reload.submit({password});
 for(let i=0;i<60&&reload.run('state.receipts.length')<2;i++)await new Promise(r=>setTimeout(r,20));
 await reload.run('queued');await reload.run('DeviceSync.flush()');
 assert.equal((await service.read()).receipts.length,2);
 assert.equal((await service.read()).transactions.length,1);
});
