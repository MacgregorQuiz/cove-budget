const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
function app(){
 const element={addEventListener(){},querySelector(){return element},querySelectorAll(){return []},showModal(){},close(){}};
 const ctx=vm.createContext({history:{replaceState(){}},location:{hash:''},document:element,window:{scrollTo(){}},crypto:require('node:crypto').webcrypto,structuredClone,setTimeout(){},clearTimeout(){},TextEncoder,TextDecoder});
 for(const [,file] of fs.readFileSync(require.resolve('../index.html'),'utf8').matchAll(/<script defer src="([^"]+)"/g)){
  const path=require.resolve('../'+file);
  vm.runInContext(fs.readFileSync(path,'utf8'),ctx,{filename:path});
 }
 const run=code=>vm.runInContext(code,ctx);
 run(`today='2032-04-16';current=month='2032-04';state=blank();demo=false;
 const put=(id,date,description,amount,category='Dining',extra={})=>state.transactions.push({id,date,description,amount,category,account:'Card',...extra});
 const ids=q=>state.transactions.filter(t=>Ledger.matches(t,Ledger.parseQuery(q))).map(t=>t.id).join();`);
 return run;
}

test('search combines words, amounts, status and an exact place',()=>{
 const run=app();
 run(`put('a','2032-04-02','UBER* EATS',52.35);put('b','2032-04-03','Uber Trip',18,'Transport');put('c','2032-04-04','Uber Eats',-9,'Dining');
 put('d','2032-04-05','Payroll',-2400,'Income');put('e','2032-04-06','Corner shop',120,'Other');`);
 for(const [q,want] of [['uber','a,b,c'],['uber >20','a'],['52.35','a'],['$52','a'],['<=18','b,c'],['is:refund','c'],['is:income','d'],['is:review','e'],['merchant:"Uber Eats"','a,c'],['shop corner','e'],['','a,b,c,d,e']])
  assert.equal(run(`ids(${JSON.stringify(q)})`),want,q);
});

test('the list asks about likely duplicates, large charges and unsorted places without changing the plan',()=>{
 const run=app();
 run(`for(let i=1;i<=6;i++)put('n'+i,'2032-03-0'+i,'Noodle Bar',20+i);
 put('big','2032-04-10','Noodle Bar',140);put('ok','2032-04-11','Noodle Bar',45);put('new','2032-04-12','Noodle Bar',22,'Other');
 put('d1','2032-04-08','Farm Shop',44.12,'Groceries');put('d2','2032-04-08','Farm Shop',44.12,'Groceries');
 put('t1','2032-04-08','TTC',3.35,'Transport');put('t2','2032-04-08','TTC',3.35,'Transport');
 put('e1','2032-04-01','Interac e-Transfer Sam',30,'Other');put('e2','2032-04-02','Interac e-Transfer Sam',90,'Other');
 put('m1','2032-04-01','Mystery',5,'Other');put('m2','2032-04-02','Mystery',6,'Other');put('later','2032-04-20','Mystery',7,'Other');
 globalThis.before=JSON.stringify(state);globalThis.list=Ledger.queue(state,today);`);
 assert.equal(run("list.map(i=>i.kind+':'+i.rows.map(t=>t.id).join('+')).join()"),'repeat:d1+d2,unusual:big,category:new,category:e2,category:m2+m1,category:e1');
 assert.equal(run("list.find(i=>i.rows[0].id==='new').hint.category"),'Dining');
 assert.equal(run("list.find(i=>i.rows[0].id==='e2').hint"),null);
 assert.equal(run('JSON.stringify(state)===before'),true);
 run("state.transactions.find(t=>t.id==='big').confirmed=true");
 assert.equal(run("Ledger.queue(state,today).some(i=>i.kind==='unusual')"),false);
});

test('undo restores edits, deletions, exclusions and rules but keeps anything changed afterwards',()=>{
 const run=app();
 run(`put('a','2032-04-01','Cafe',5,'Other');put('b','2032-04-02','Cafe',6);put('c','2032-04-03','Books',9,'Shopping');put('d','2032-04-03','Books',9,'Shopping');
 globalThis.before=JSON.stringify(state);`);
 run("globalThis.r=Ledger.track(state,['a','b'],()=>Ledger.setCategory(state,['a'],'Social',true))");
 assert.equal(run("state.transactions.map(t=>t.category).join()"),'Social,Social,Shopping,Shopping');
 assert.equal(run('JSON.stringify(state.rules)'),'[{"name":"Cafe","category":"Social"}]');
 run('Ledger.revert(state,r)');
 assert.equal(run('JSON.stringify(state)===before'),true);
 run("r=Ledger.track(state,['a','c'],()=>{state.transactions=state.transactions.filter(t=>!['a','c'].includes(t.id))});Ledger.revert(state,r)");
 assert.equal(run('JSON.stringify(state)===before'),true);
 run("r=Ledger.track(state,['d'],()=>Audit.move(state,'d',false))");
 assert.equal(run('state.excluded.length'),1);
 run('Ledger.revert(state,r)');
 assert.equal(run('JSON.stringify(state)===before'),true);
 run("r=Ledger.track(state,['a','b'],()=>Ledger.setCategory(state,['a','b'],'Travel',false));state.transactions[1].amount=7;globalThis.out=Ledger.revert(state,r)");
 assert.equal(run('JSON.stringify(out)'),'{"restored":1,"kept":1}');
 assert.equal(run("state.transactions[0].category+state.transactions[1].category+state.transactions[1].amount"),'OtherTravel7');
});

test('category changes protect income direction and linked annual bills',()=>{
 const run=app();
 run("put('a','2032-04-01','Shop',5);put('b','2032-04-01','Insurance',500,'Bills',{fundId:'f',fundCap:500});globalThis.before=JSON.stringify(state)");
 assert.throws(()=>run("Ledger.setCategory(state,['a'],'Income',false)"),/money in/);
 assert.throws(()=>run("Ledger.setCategory(state,['b'],'Transfers',false)"),/annual fund/);
 assert.equal(run('JSON.stringify(state)===before'),true);
});

test('saved views survive a plan reload, merge across devices and reject malformed data',()=>{
 const run=app();
 run("state.views=[{id:'v',name:'Big nights',q:'>100',account:'',category:'Dining',period:'all'}]");
 assert.equal(run('JSON.stringify(validate(state).views)===JSON.stringify(state.views)'),true);
 assert.equal(run('validate({...state,views:undefined}).views.length'),0);
 assert.equal(run("(()=>{const base={...state,views:[]},remote={...base,cash:9};return Reconcile.merge(base,state,remote).views.length})()"),1);
 for(const bad of ["{period:'week'}","{category:'Nope'}","{name:' '}","{q:5}"])assert.throws(()=>run(`Ledger.validate([{...state.views[0],...${bad}}])`),/saved transaction views/);
});

test('quick add drafts a purchase from past activity and escapes unfamiliar text',()=>{
 const run=app();
 run("put('a','2032-04-01','TIM HORTONS #22',4,'Social')");
 assert.equal(run("JSON.stringify(Command.quick('tim hortons 4.50'))"),'{"description":"Tim Hortons","amount":4.5,"category":"Social","account":"Card"}');
 assert.equal(run("Command.quick('>100')"),null);
 assert.equal(run("Command.quick('coffee 0')"),null);
 assert.equal(run("Command.find('tim').some(o=>o.act==='ledgerMerchant'&&o.val==='Tim Hortons')"),true);
 run("put('x','2032-04-02','<img src=x>',4,'Other');page='Review'");
 assert.doesNotMatch(run('Ledger.review()+Ledger.list(state.transactions,9)'),/<img src=x>/i);
});

test('the daily share uses only what is left this month and hides with other amounts',()=>{
 const run=app();
 run("state.budgets.Dining=400;put('a','2032-04-02','Cafe',100)");
 assert.match(run('Audit.budget()'),/\$20 a day<\/b> for the 15 days left/);
 assert.doesNotMatch(run('hidden=true;Audit.budget()'),/a day/);
 assert.doesNotMatch(run("hidden=false;state.budgets.Dining=50;Audit.budget()"),/a day/);
});
