'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

function app(hash='',stored=null){
 const elements=new Map();
 const document={addEventListener(){},querySelector(q){
  if(!elements.has(q))elements.set(q,{innerHTML:'',addEventListener(){},querySelector:document.querySelector,
   querySelectorAll(){return []},showModal(){this.open=true},close(){this.open=false},scrollIntoView(){}});
  return elements.get(q)
 }};
 const c=vm.createContext({document,location:{hash},window:{scrollTo(){}},localStorage:{getItem:key=>key==='cove-budget-v1'?stored:null},
  crypto:require('node:crypto').webcrypto,TextEncoder,TextDecoder,setTimeout(){},clearTimeout(){}});
 const read=name=>fs.readFileSync(require.resolve('../'+name),'utf8');
 for(const [,src] of read('index.html').matchAll(/<script defer src="([^"]+)"/g))vm.runInContext(read(src),c);
 return src=>vm.runInContext(src,c)
}
function fixture(){
 const run=app();
 run(`today='2030-04-15'; month=current='2030-04';
 const row=(id,amount,extra={})=>({id,description:'Shop',date:'2030-04-02',account:'A',category:'Dining',amount,...extra});
 const totalNow=()=>Audit.summary(state,month,today);`);
 return run
}
test('startup and a dismissed unlock dialog leave the ledger empty, including direct links',()=>{
 for(const stored of [null,'{"cove":1}']){
  const run=app('#reconcile',stored);
  run('dialog.close();render()');
  assert.equal(run('state.transactions.length'),0);
  assert.equal(run('state.goals.length'),0);
  assert.match(run('main.innerHTML'),stored?/data-act="unlock"/:/data-act="open"/);
  assert.doesNotMatch(run('main.innerHTML'),/data-act="edit"|sample data|demo plan/i);
 }
});
test('net spending uses cents and subtracts refunds, including purchases outside category limits',()=>{
 const run=fixture();
 run(`state.budgets.Dining=20;
 state.transactions=[row('a',18.71),row('b',-3.25),row('c',5.02,{category:'Other'}),
  row('d',100,{category:'Transfers'}),row('e',100,{category:'Investments'}),
  row('f',-100,{category:'Income'}),row('g',55,{date:'2030-04-16'}),row('h',30,{date:'2030-03-02'})];`);
 assert.equal(run('totalNow().spend'),20.48);
 assert.equal(run('totalNow().count'),3);
 assert.equal(run('totalNow().left'),-.48);
 assert.equal(run('totalNow().outside'),5.02);
 assert.equal(run('totalNow().review'),1);
 assert.match(run('Audit.budget()'),/Over budget/);
 assert.doesNotMatch(run('hidden=true;Audit.budget()'),/20\.48|0\.48|5\.02/);
 assert.equal(run('state.transactions[2].confirmed=true;totalNow().review'),0);
});
test('budget left includes rollovers, and missing budgets are not treated as set',()=>{
 const run=fixture();
 assert.equal(run('totalNow().set'),false);
 run(`state.budgets.Dining=40;state.rolls.Dining={mode:'surplus',start:'2030-03',cap:10};
 state.transactions=[row('a',5,{date:'2030-03-04'}),row('b',33.33)]`);
 assert.equal(run('totalNow().limit'),50);
 assert.equal(run('totalNow().left'),16.67);
});
test('coverage shows last actual entry per account and net spending for the selected month',()=>{
 const run=fixture();
 run(`const coverage=Audit.coverage([row('a',7,{date:'2030-04-15'}),row('b',4,{account:'B',date:'2030-03-10'}),
 row('c',30,{account:'B',date:'2030-04-17'}),row('d',-2),row('e',19,{category:'Transfers'})],month,today)`);
 assert.equal(run('coverage.length'),2);
 assert.equal(run("coverage.find(a=>a.account==='A').net"),5);
 assert.equal(run("coverage.find(a=>a.account==='A').late"),false);
 assert.equal(run("coverage.find(a=>a.account==='B').last"),'2030-03-10');
 assert.equal(run("coverage.find(a=>a.account==='B').late"),true);
 assert.equal(run("coverage.find(a=>a.account==='B').net"),0);
});
test('the records shortcut opens after a plan is available and escapes imported text',()=>{
 const run=fixture();
 run(`location.hash='#reconcile';const planForReview=blank();
 planForReview.transactions=[row('x',5,{account:'<em>Example</em>'})];
 loadPlan(planForReview,null)`);
 assert.equal(run('dialog.open'),true);
 assert.match(run('dialog.innerHTML'),/data-act="auditCompare"/);
 assert.match(run('dialog.innerHTML'),/&lt;em&gt;Example/);
 assert.doesNotMatch(run('dialog.innerHTML'),/<em>Example/);
});
test('compare and apply only correct matching unconfirmed prior categories, without importing new charges',()=>{
 const run=fixture();
 run(`const local=[row('a',10,{category:'Other',review:'Check'}),row('b',11,{category:'Other',confirmed:true}),
  row('c',12,{category:'Shopping'}),row('d',13),row('e',14)];
 const checked=[10,11,12,13,15].map(n=>row('x'+n,n,{category:'Bills',priorCategory:'Other',sourceLabel:'SHOP PASS'}));
 checked[3].category='Dining';checked[3].review='Check this';
 const auditResult=Audit.compareFile(local,checked);`);
 assert.equal(run('auditResult.pairs.length'),4);
 assert.equal(run('auditResult.pairs.filter(p=>p.update).length'),1);
 assert.equal(run('auditResult.extras.length'),1);
 assert.equal(run('auditResult.missing.length'),1);
 assert.equal(run('local[0].category'),'Other');
 run('Audit.apply(auditResult.pairs)');
 assert.equal(run("local.map(t=>t.category).join()"),'Bills,Other,Shopping,Dining,Dining');
 assert.equal(run("local.map(t=>t.amount).join()"),'10,11,12,13,14');
 assert.equal(run('local[0].sourceLabel'),'SHOP PASS');
 assert.equal(run('Audit.needsReview(local[0])'),false);
 assert.equal(run('local[3].review'),'Check this');
 assert.equal(run('Audit.compareFile(local,checked).pairs.some(p=>p.update)'),false);
});
test('a conflicting number of identical entries, ambiguous labels or a different account cannot trigger corrections',()=>{
 const run=fixture();
 run(`const a=row('a',7), b=row('b',7), c=row('c',7,{category:'Shopping',priorCategory:'Dining',sourceLabel:'SHOP'});
 const d={...c,category:'Health'};`);
 for(const incoming of ['[c]','[c,d]','[c,c,c]','[{...c,account:"B"}]','[{...c,amount:-7}]']){
  assert.equal(run('Audit.compareFile([a,b],'+incoming+').pairs.length'),0)
 }
 assert.equal(run('Audit.compareFile([a,b],[c,c]).pairs.length'),2);
});
test('equal entries remain separate until excluded, can be restored and can be marked distinct',()=>{
 const run=fixture();
 run(`const s=blank();s.transactions=[row('a',7),row('b',7),row('c',7,{account:'B'}),row('d',-7)];
 loadPlan(s,null)`);
 assert.equal(run('Audit.repeats(state.transactions).length'),1);
 assert.equal(run('totalNow().spend'),14);
 assert.equal(run("Audit.move(state,'a',false)"),true);
 assert.equal(run("Audit.move(state,'b',false)"),false);
 assert.equal(run('totalNow().spend'),7);
 assert.equal(run('validate(JSON.parse(JSON.stringify(state))).excluded.length'),1);
 assert.equal(run("Audit.move(state,'a',true)"),true);
 assert.equal(run('totalNow().spend'),14);
 run("Audit.act('auditKeep','a')");
 assert.equal(run('Audit.repeats(state.transactions).length'),0);
 assert.equal(run('state.transactions.length'),4);
 assert.equal(run('totalNow().spend'),14);
});
test('legacy plans have no exclusions, malformed exclusion lists and rows are rejected',()=>{
 const run=fixture();
 assert.equal(run('const legacy=blank();delete legacy.excluded;validate(legacy).excluded.length'),0);
 for(const invalid of ['{}','[{}]',"[row('x',42,{category:'No such category'})]","[row('x',NaN)]"]){
  assert.throws(()=>run('validate({...legacy,excluded:'+invalid+'})'))
 }
});

test('review groups for similar purchases across accounts are read-only and exclude transfers',()=>{
 const run=fixture();
 run(`state.transactions=[row('a',7),row('b',7),row('c',7,{account:'B'}),row('d',7,{category:'Transfers',account:'C'}),row('e',-7)];
 const matched=Audit.across(state.transactions);`);
 assert.equal(run('matched.length'),1);
 assert.equal(run('matched[0].length'),3);
 assert.equal(run('Audit.repeats(state.transactions)[0].length'),2);
 assert.equal(run('state.transactions.length'),5);
});
