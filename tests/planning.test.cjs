const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
function app(){
 const handlers={};
 const element={addEventListener(name,handler){handlers[name]=handler},querySelector(){return element},querySelectorAll(){return []},showModal(){},close(){}};
 const ctx=vm.createContext({handlers,history:{replaceState(){}},location:{hash:''},document:element,window:{scrollTo(){}},crypto:require('node:crypto').webcrypto,setTimeout,clearTimeout,TextEncoder,TextDecoder});
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 for(const match of html.matchAll(/<script defer src="([^"]+)"/g)){
  const path=require.resolve('../'+match[1]);
  vm.runInContext(fs.readFileSync(path,'utf8'),ctx,{filename:path});
 }
 return code=>vm.runInContext(code,ctx);
}

test('updates retain matching timeline entries, do not alter other data and keep benefits unconfirmed',()=>{
 const run=app();
 run(`state=blank();state.salary=42000;state.events.push({type:'bonus',month:'2031-05',amount:900});demo=false;
 const input={salary:0,transactions:[],events:[{type:'bonus',month:'2031-05',amount:19},{type:'bonus',month:'2032-05',amount:4000,high:8000},{type:'benefit',confirmed:true,month:'2032-03',amount:800,monthly:35}]};
 state.events.push(...newEvents(input));`);
 assert.equal(run('newEvents(input).length'),0);
 assert.equal(run('state.events.length'),3);
 assert.equal(run('state.salary'),42000);
 assert.equal(run('state.events[0].amount'),900);
 assert.equal(run('state.events[2].confirmed'),false);
 assert.equal(run('validate(state).events[1].high'),8000);
 assert.throws(()=>run("newEvents({events:[{type:'bonus',month:'2031-01',amount:50,high:20}]})"));
 assert.throws(()=>run("newEvents({events:[{type:'benefit',month:'2031-01',amount:50,monthly:-2,confirmed:true}]})"));
});
test('month and scenario controls update the forecast, disclosure and summary together',()=>{
 const run=app();
 run(`state=blank();state.bonusRate=60;state.budgets.Health=100;state.events=[{type:'bonus',month:add(current,13),amount:2000,high:6000},{type:'benefit',month:current,amount:250,monthly:50,confirmed:false}];demo=false;page='Forecast';render();`);
 assert.equal(run('chartData[13].bonus'),2400);
 assert.equal(run('chartData[0].benefit'),0);
 assert.match(run('forecast()'),/Upcoming changes/);
 run("main.onchange({target:{id:'bonusCase',value:'none'}});main.onchange({target:{id:'estimate',checked:true}})");
 assert.equal(run('chartData[13].bonus'),0);
 assert.equal(run('chartData[0].benefit'),50);
 run("main.onchange({target:{id:'scenario',checked:false}})");
 assert.equal(run('chartData[0].benefit'),0);
});
test('review groups reconcile and escape merchant names',()=>{
 const run=app();
 run(`state=blank();state.transactions=[{date:current+'-01',description:'Membership fee instalment',amount:12,account:'<script>',category:'Bills'}];`);
 assert.equal(run('moneyChecks()[0].total'),12);
 assert.match(run('checkPanel()'),/&lt;script&gt;/);
 assert.doesNotMatch(run('checkPanel()'),/<script>/);
});
test('after unlocking, a pending update request opens the local file prompt only once',()=>{
 const run=app();
 run("updateRequested=true;handlers.close()");
 assert.equal(run('updateRequested'),true);
 run("demo=false;handle={};handlers.close()");
 assert.match(run('dialog.innerHTML'),/Review updates/);
 assert.equal(run('updateRequested'),false);
 run("state.bonus=600;state.bonusMonth=5");
 assert.match(run("overlapNotice([{type:'bonus',month:'2032-05'}])"),/Both amounts count/);
 assert.equal(run("overlapNotice([{type:'bonus',month:'2032-06'}])"),'');
});
test('category reports show all prior calendar buckets, average and drill-down controls',()=>{
 const run=app();
 run("state=blank();today='2032-05-10';current='2032-05';month='2032-04';category='Social';page='Detail';state.transactions=[{date:'2032-03-01',description:'Cafe',amount:88,account:'A',category:'Social'}, {date:'2032-04-02',description:'Festival',amount:110,account:'A',category:'Social'}]");
 for(const n of [3,6,12,24,36,60]){
  const html=run('lookback='+n+';trendDetail()');
  assert.equal(html.split('data-act="trendMonth"').length,n+2);
  assert.match(html,/Apr<small>’32/);
  assert.match(html,/Prior average <b>\$88.00/);
  assert.match(html,/data-act="dayRows"/);
  assert.doesNotMatch(html,/NaN|Infinity|undefined/);
 }
 run("chartRows('trendMonth','2032-03')");
 assert.match(run('dialog.innerHTML'),/Cafe/);
 assert.doesNotMatch(run('dialog.innerHTML'),/Festival/);
});
test('the optional coach receives only explicitly selected rounded fields',()=>{
 const run=app();
 run("state=blank();state.salary=68000;today='2032-05-10';current='2032-05';month='2032-04';state.transactions=[{date:'2032-04-03',description:'Private merchant',account:'Personal',category:'Dining',amount:34.99},{date:'2032-04-04',description:'Unselected',account:'Card',category:'Health',amount:200}]");
 const summary=JSON.parse(run("JSON.stringify(coachSummary(insightData(),['Dining']))"));
 assert.deepEqual(summary,{months:0,partial:false,categories:[{category:'Dining',spend:35,average:0,limit:0,count:1}]});
 assert.equal(run("estimateTrim(insightData().categories.filter(c=>optionalCategories.includes(c.category)),10)"),3.5);
});

test('report shortcuts open the right report after unlock without changing the plan',()=>{
 const run=app();
 run("location.hash='#category/Social';loadPlan(blank(),null,'2032-04')");
 assert.equal(run('category'),'Social');
 assert.equal(run('page'),'Detail');
 run("location.hash='#insights';loadPlan(blank(),null,'2032-04')");
 assert.equal(run('page'),'Insights');
 assert.equal(run('month'),'2032-04');
 assert.equal(run("location.hash='#category/Unknown';reportShortcut()"),false);
});
