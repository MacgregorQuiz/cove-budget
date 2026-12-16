const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
require('../advisor.js');
const end='2030-05-08';
const at=n=>new Date(Date.parse(end)+n*86400000).toISOString().slice(0,10);
const records=Array.from({length:36},(_,i)=>({date:at(-7*i),category:'Social',amount:40}));
test('local estimate uses earlier examples only and holds out weeks to measure error',()=>{
 const result=Advisor.predict(records,end);
 assert.equal(result.status,'ready');
 assert.equal(result.estimate,40);
 assert.equal(result.error,0);
 assert.equal(result.tests,8);
 assert.equal(result.start,at(1));assert.equal(result.end,at(7));
 assert.deepEqual(Advisor.predict([...records,{date:at(1),category:'Dining',amount:2000},
  {date:end,category:'Transfers',amount:3000},{date:end,category:'Income',amount:-50}],end),result);
 const changed=Advisor.predict([{...records[0],amount:120},...records.slice(1)],end);
 assert.equal(changed.error,10);
});
test('a stale ledger, missing recent week or insufficient history cannot produce a forecast',()=>{
 assert.equal(Advisor.predict(records.slice(1),end).status,'stale');
 assert.equal(Advisor.predict(records.slice(0,7),end).status,'sparse');
 assert.equal(Advisor.predict(records.filter((_,i)=>i!==2),end).status,'sparse');
});
test('savings experiments use integer cents and never cut necessities',()=>{
 const a=Advisor.allocate([{category:'Housing',spend:800},{category:'Social',spend:25.56,average:12},
  {category:'Dining',spend:90,average:100},{category:'Shopping',spend:-4}],28);
 assert.equal(a.ideas[0].cut,5.11);assert.equal(a.ideas[1].cut,18);assert.equal(a.remaining,4.89);
});
function app(){
 const el={addEventListener(){},querySelector(){return el},querySelectorAll(){return []},close(){},scrollIntoView(){}};
 const ctx=vm.createContext({document:el,window:{scrollTo(){}},crypto:require('node:crypto').webcrypto,location:{hash:''},TextEncoder,TextDecoder});
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 for(const [,src] of html.matchAll(/<script defer src="([^"]+)"/g))vm.runInContext(fs.readFileSync(require.resolve('../'+src),'utf8'),ctx);
 vm.runInContext(`function sample(){
  const s=blank();
  s.goals=['A','B'].map(name=>({id:uid(),name,type:'savings',saved:15,target:100,monthly:5,deadline:'2035-01-01'}));
  s.transactions=[{id:uid(),date:today,description:'Test',account:'X',category:'Social',amount:15}];
  s.budgets.Social=100;
  return s
 }state=sample();demo=false`,ctx);
 return code=>vm.runInContext(code,ctx)
}
test('on-device questions provide traceable answers, respect category credits and ignore unrecognized prompts',()=>{
 const run=app();
 run(`state=blank();month=current='2030-05';today='2030-05-08';
 state.transactions=[['2030-04-03','Social',50],['2030-05-03','Social',80],['2030-05-05','Social',-10],['2030-05-04','Transfers',1600]].map(([date,category,amount])=>({category,date,amount,account:'One',description:'<unsafe>'}));
 state.budgets.Social=120;state.rolls.Social={start:'2030-04',mode:'surplus',cap:20};const original=JSON.stringify(state)`);
 const q=s=>run('Questions.answer('+JSON.stringify(s)+')');
 assert.match(q('Why was Social higher?'),/\$70.00.*\+\$20.00.*\$50.00/);
 assert.doesNotMatch(q('Why was Social higher?'),/<unsafe>/i);
 assert.match(q('Where can I save $12?'),/Cut Social by \$12.00/);
 assert.match(q('Am I over budget on social?'),/\$140.00.*\$70.00 remains/);
 assert.match(q('How much can I spend until payday?'),/Confirm/);
 assert.match(q('How much debt do I have?'),/Add current balances/);
 assert.match(q('What did I spend on Social last month?'),/April 2030.*\$50.00/);
 assert.match(q('Which shares should I buy?'),/Try “Why/);
 assert.equal(run('JSON.stringify(state)===original'),true);
});
test('upgrades accept older plans, preserve settings on reload and open all new destinations',()=>{
 const run=app();
 run("const old=blank();for(const k of Object.keys(modules))delete old[k];state=validate(old)");
 for(const name of ['wealth','payday','billwatch','lifestyle','rolls'])assert.ok(run('state.'+name));
 run("state=validate(sample());const cloned=validate(JSON.parse(JSON.stringify(state)))");
 for(const name of ['wealth','payday','billwatch','lifestyle','rolls'])assert.equal(run('JSON.stringify(state.'+name+')===JSON.stringify(cloned.'+name+')'),true);
 for(const dest of ['wealth','planning','weekly','lifestyle','rollovers','subscriptions','coach']){
  assert.ok(run("location.hash='#"+dest+"';reportShortcut()"));
 }
 assert.doesNotMatch(run("nav.map(n=>({Overview:overview,Insights:insightsView,Planning:()=>Payday.view()+BillWatch.view(),Weekly:Weekly.view,Wealth:Wealth.view,Budgets:budgets}[n]?.()||'')).join('')"),/NaN|undefined|Infinity/);
});
test('questions focus the matching tool and keep the savings target in sync',()=>{
 const run=app();
 run("let focused;const askNow=q=>{focused=null;Questions.answer(q,(tab,amount)=>{focused=[tab,amount]});return JSON.stringify(focused)}");
 assert.equal(run("askNow('Where can I save $150?')"),'["save",150]');
 assert.equal(run("askNow('What will I spend next week?')"),'["week",null]');
 assert.equal(run("askNow('Why was Social higher?')"),'["change",null]');
 assert.equal(run("askNow('Why was Social higher last month?')"),'null');
});
test('browser readiness check never initiates a download on its own',async()=>{
 const run=app();
 run("const element=$('button');element.dataset={};element.isConnected=true;let started=false;globalThis.LanguageModel={availability:async()=>'downloadable',create:()=>{started=true}}");
 await run('Advisor.detect()');
 assert.equal(run('started'),false);
 assert.equal(run('element.dataset.act'),'advisorSetup');
});
test('browser model only receives flexible category totals and destroys its session',async()=>{
 const run=app();
 run(`let received='',closed=false;globalThis.AbortSignal={timeout:()=>({})};globalThis.LanguageModel={availability:async()=>'available',create:async()=>({prompt:async x=>{received=x;return 'Sample answer'},destroy(){closed=true}})};
 state=blank();state.transactions=[{date:today,category:'Social',description:'Private Name',account:'Secret Nickname',amount:200},{date:today,category:'Health',description:'Clinic',account:'Secret Nickname',amount:300}];`);
 await run('Advisor.generate()');
 assert.equal(run('closed'),true);assert.match(run('received'),/Social/);
 assert.doesNotMatch(run('received'),/Private Name|Secret Nickname|Health|Clinic/);
});
