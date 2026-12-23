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

test('monthly guardrails combine only selected categories, respect refunds, and preview edits once',()=>{
 const run=app();
 run(`today='2032-04-16';current=month='2032-04';state=blank();demo=false;
 state.guardrails=Guardrails.validate([{id:'d',limit:400,categories:['Dining','Social'],warn:80,pause:'Shopping'}]);
 state.transactions=[['04-02','Social',220],['04-12','Dining',110],['04-13','Dining',-10],['04-17','Dining',600],['03-30','Social',50],['04-12','Travel',90]]
  .map(([d,category,amount])=>({date:'2032-'+d,amount,category,description:'Cafe',account:'Test'}));
 const original=JSON.stringify(state);`);
 assert.match(run('Guardrails.banner()'),/\$80.00 left/);
 assert.match(run("Guardrails.advice('Dining',80)"),/Limit reached · Pause Shopping/);
 assert.equal(run("Guardrails.advice('Shopping',99)"),'');
 assert.equal(run("Guardrails.advice('Travel',99)"),'');
 assert.match(run("Guardrails.advice('Dining',120,state.transactions[1])"),/\$330.00 of \$400.00/);
 assert.equal(run("Guardrails.evaluate(state.guardrails,state.transactions,'2032-05-01')[0].spent"),0);
 assert.equal(run('JSON.stringify(state)===original'),true);
 run("state.transactions[0].amount=325");
 assert.match(run("Guardrails.advice('Shopping',5)"),/\$25.00 over · Pause Shopping/);
 assert.match(run('overview()'),/Pause Shopping/);
 assert.doesNotMatch(run('hidden=true;overview()'),/Pause Shopping/);
});

test('older plans load, validation rejects unsafe rules, funds survive plan validation',()=>{
 const run=app();
 run("state=blank();delete state.guardrails;delete state.funds;state=validate(state)");
 assert.equal(run('state.funds.length+state.guardrails.length'),0);
 run(`const rule={id:'d',limit:40,warn:80,pause:'',categories:['Dining']};
 const f={id:'x',name:'<img onload=test>',amount:1500.19,saved:50,start:current,due:add(current,8)};
 state.funds=[f];state.guardrails=[rule];state=validate(state);`);
 assert.match(run('Planning.view()'),/&lt;img onload=test&gt;/);
 assert.doesNotMatch(run('Planning.view()'),/<img onload=test>|NaN|undefined/);
 assert.equal(run('state.funds[0].amount'),1500.19);
 for(const patch of ["limit:0","warn:-1","limit:0.001","categories:[]","categories:['Income']","categories:['Dining','Dining']","pause:'Transfers'"]){
  assert.throws(()=>run('Guardrails.validate([{...rule,'+patch+'}])'));
 }
 for(const patch of ["amount:0","saved:-1","saved:1600","due:'2030-20'","due:add(current,12)","start:add(current,9)","name:''"]){
  assert.throws(()=>run('Funds.validate([{...f,'+patch+'}])'));
 }
 assert.throws(()=>run('Funds.validate([f,f])'));
});

test('future Overview includes regular and trial expenses',()=>{
 const run=app();
 run(`state=blank();state.salary=14400;state.rate=100;state.budgets.Bills=1000;
 trial={amount:600,cadence:'once',month:add(current,1)}`);
 assert.equal(run('totals(add(current,1)).available'),-400);
 assert.equal(run('totals(add(current,2)).available'),200);
});

test('linked annual payments stay in spending while reserved cash is counted once across screens',()=>{
 const run=app();
 run(`state=blank();state.cash=1000;
 state.funds=[{id:'a',name:'Insurance',amount:1200,saved:1100,start:current,due:current}];
 state.transactions=[{date:today,category:'Bills',description:'Insurance',account:'Example',amount:1240,fundId:'a'}];
 const before=JSON.stringify(state);`);
 assert.equal(run('totals(current).spend'),1240);
 assert.equal(run('totals(current).regular'),40);
 assert.equal(run('totals(current).available'),-140);
 assert.match(run('forecast()'),/Annual funds/);
 assert.equal(run('chartData[0].cash'),860);
 assert.equal(run('chartData[1].cash'),760);
 assert.equal(run('JSON.stringify(state)===before'),true);
 assert.equal(run('Forecast.history(state,add(current,1)).average'),40);
 assert.equal(run('state.transactions[0].fundId="missing";forecastRuns(1).plan[0].cash'),-340);
});

test('annual suggestions exclude a confirmed prior charge from averages even after repricing',()=>{
 const run=app();
 run(`today='2032-02-08';current=month='2032-02';state=blank();demo=false;
 state.transactions=['2031-01-03','2032-01-03'].map(date=>({date,description:'Spotify',amount:120,account:'A',category:'Bills'}));
 state.transactions.push({date:'2032-01-04',amount:50,account:'A',category:'Dining',description:'Cafe'});
 const candidate=BillWatch.renewals(state.transactions,today).annual[0];
 let submitFund;modal=(title,body,fn)=>{submitFund=fn};save=()=>{};
 Funds.act('fundsSuggest',candidate.id);`);
 assert.equal(run('Forecast.history(state,current).average'),170);
 run("submitFund({name:'Music',due:'2033-01',amount:120,saved:0,linkPrior:'on'})");
 assert.equal(run('Forecast.history(state,current).average'),50);
 assert.equal(run('state.transactions[1].amount'),120);
 run(`Funds.act('fundsEdit',state.funds[0].id);submitFund({name:'Music',due:'2032-12',amount:115,saved:0})`);
 assert.equal(run('Forecast.history(state,current).average'),50);
 assert.equal(run('Funds.eligible(state.transactions[1],state.funds[0],state.transactions[1])'),true);
 assert.equal(run('Funds.eligible(state.transactions[2],state.funds[0])'),false);
});

test('Overview previews prior months with no current records and respects privacy',()=>{
 const run=app();
 run(`state=blank();demo=false;state.budgets.Housing=1500;
 state.transactions=[{date:add(current,-5)+'-04',description:'Example',account:'Card',category:'Dining',amount:9.25}]`);
 const html=run('Home.view()');
 assert.match(html,/Recorded history/);
 assert.match(html,/class="homeNumber">—/);
 assert.match(html,/stackSide stackUp/);
 assert.doesNotMatch(html,/Housing · plan|Import a statement to begin/);
 assert.match(run("let body='';modal=(title,b)=>{body=b};Home.act('homePoint',add(current,-5));body"),/\$9.25/);
 assert.doesNotMatch(run('hidden=true;Home.view()'),/Recorded history|stackHit|\$9.25/);
});

test('future Overview and Forecast share the goal schedule and scenario pay',()=>{
 const run=app();
 run(`state=blank();state.goals=[{id:'g',name:'Trip',target:600,saved:0,deadline:add(current,2)+'-01'}];
 state.events=[{month:add(current,2),type:'bonus',amount:1000}];`);
 assert.equal(run('totals(add(current,2)).saved'),200);
 assert.equal(run('totals(add(current,2)).income'),550);
 assert.equal(run('scenario=false;totals(add(current,2)).income'),0);
 assert.equal(run('totals(add(current,3)).saved'),0);
});

test('recorded current spend and investments are floors, with a separate trial and stress case',()=>{
 const run=app();
 run(`state=blank();state.cash=1200;state.budgets.Bills=100;horizon=3;
 state.transactions=[['Bills',125],['Dining',30],['Dining',-5],['Investments',20],['Transfers',800],['Income',-500]]
  .map(([category,amount])=>({date:today,category,amount}));
 state.transactions.push({date:add(current,-1)+'-01',category:'Bills',amount:75});
 trial={month:add(current,1),amount:600,cadence:'annual'};const before=JSON.stringify(state);`);
 const html=run('forecast()');
 assert.equal(run('chartData[0].cash'),1030);
 assert.equal(run('chartData[1].cash'),330);
 assert.equal(run('chartData[2].cash'),230);
 assert.match(html,/\$50.00\/mo/);
 assert.match(html,/10% higher regular spending.*\$210.00/);
 assert.match(html,/Without trial expense.*\$830.00/);
 assert.equal(run("spending='history';chartPanel(3,true);chartData.at(-1).cash"),280);
 assert.equal(run("forecast();chartData.at(-1).cash"),280);
 assert.equal(run('JSON.stringify(state)===before'),true);
 assert.equal(run("loadPlan(blank(),null);trial"),null);
});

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
function reviewFixture(rows){
 const run=app();
 run(`state=blank();today='2032-05-15';current=month='2032-05';state.salary=84000;
  state.transactions=${JSON.stringify(rows)}.map(([date,category,amount,account='Card'])=>({
   date:'2032-'+date,category,amount,description:'Sample',account
  }));
  const snapshotReview=()=>monthlyReview(patternMonths().at(-1),insightData());`);
 return run;
}

test('monthly review separates net cash flow from goal logs, balances and planned pay',()=>{
 const run=reviewFixture([
  ['05-01','Income',-2500.25],['05-14','Income',25],['05-03','Housing',1200],
  ['05-09','Dining',115.20],['05-09','Dining',-10.05],['05-11','Transfers',300],
  ['05-13','Investments',200],['05-16','Dining',300],['05-17','Income',-1000]
 ]);
 run(`state.goals=[{id:'g',name:'A <trip>',type:'savings',saved:950,monthly:500,target:2000}];
  state.progress.entries=[['04-30',60],['05-02',40.20],['05-15',20.01],['05-16',70]]
   .map(([d,amount],i)=>({id:'x'+i,goal:'g',date:'2032-'+d,amount}));
  const before=JSON.stringify(state);`);
 const html=run('snapshotReview()');
 assert.match(html,/Recorded surplus/);
 assert.match(html,/\$1,170\.10/);
 assert.match(html,/\$2,475\.25/);
 assert.match(html,/\$1,305\.15/);
 assert.match(html,/\$60\.21 logged · 2 entries/);
 assert.match(html,/A &lt;trip&gt;/);
 assert.match(html,/data-act="flow" data-val="2032-05"/);
 assert.doesNotMatch(html,/A <trip>|950\.00|500\.00|NaN|undefined/);
 assert.equal(run('JSON.stringify(state)===before'),true);
 assert.match(run("month='2032-04';snapshotReview()"),/\$60\.00 logged · 1 entry/);
 assert.doesNotMatch(run("month='2032-06';snapshotReview()"),/logged|Recorded surplus|progressLog/);
});

test('missing sides never imply a surplus, recorded zero income and credits keep their signs',()=>{
 const run=reviewFixture([['05-10','Dining',20.25]]);
 assert.match(run('snapshotReview()'),/No income recorded/);
 assert.doesNotMatch(run('snapshotReview()'),/deficit|surplus|above the|below the/i);
 run("state.transactions.push({date:'2032-05-01',category:'Income',amount:0})");
 assert.match(run('snapshotReview()'),/Recorded deficit[\s\S]*\$20\.25/);
 run("state.transactions.push({...state.transactions[0],amount:-20.25})");
 assert.match(run('snapshotReview()'),/Break-even/);
 assert.match(run('state.transactions[2].amount=-35;snapshotReview()'),/Recorded surplus[\s\S]*-\$14\.75/);
 assert.match(run('state.transactions=[state.transactions[1]];snapshotReview()'),/No spending recorded/);
 assert.match(run('state.transactions=[];snapshotReview()'),/No income or spending recorded/);
 assert.doesNotMatch(run('snapshotReview()'),/NaN|Infinity|undefined|Recorded surplus|Recorded deficit/);
});

test('category changes use matched days, include vanished categories and skip gaps and future records',()=>{
 const run=reviewFixture([
  ['02-06','Dining',12],['02-20','Dining',600],['03-01','Income',-300],
  ['04-02','Shopping',180],['04-09','Dining',-2],['05-08','Dining',30],
  ['05-18','Dining',99],['05-15','Investments',30]
 ]);
 const html=run('snapshotReview()');
 assert.match(html,/Days 1–8 · 2 of 3/);
 assert.match(html,/\$66\.00 below the \$96\.00 average/);
 assert.match(html,/data-act="detail" data-val="Shopping">Shopping changed most \(-\$90\.00\)/);
 assert.match(html,/\+\$24\.00/);
 assert.equal(run("insightData().ranked[0].change===compare('Dining').delta"),true);
 assert.match(run("month='2032-04';snapshotReview()"),/Full calendar months[\s\S]*Dining/);
 assert.match(run('snapshotReview()'),/\$434\.00 below the \$612\.00 average/);
});

test('late pay remains in the surplus while the last expense or refund sets the coverage warning',()=>{
 const run=reviewFixture([
  ['05-01','Income',-2000],['05-15','Income',-2000],['05-03','Dining',50],
  ['05-14','Transfers',200],['05-16','Shopping',100],['04-02','Dining',40]
 ]);
 const html=run('snapshotReview()');
 assert.match(html,/Recorded surplus[\s\S]*\$3,950\.00/);
 assert.match(html,/Last expense or refund · May 3, 2032[\s\S]*Later spending may be missing/);
 assert.doesNotMatch(html,/Through May 15/);
 assert.match(html,/Days 1–3/);
 run("state.transactions.push({...state.transactions[2],date:today,amount:-5})");
 assert.match(run('snapshotReview()'),/Last expense or refund · May 15, 2032/);
 assert.doesNotMatch(run('snapshotReview()'),/Later spending may be missing/);
});

test('partial historical account activity qualifies the comparison without claiming missing imports',()=>{
 const run=reviewFixture([
  ['03-05','Dining',50,'A'],['03-25','Housing',1500,'B'],['04-05','Dining',50,'A']
 ]);
 const html=run("month='2032-04';snapshotReview()");
 assert.match(html,/reviewHeadline[^]*1 of 2 accounts for April 2032[^]*may be inactive[^]*\$1,500\.00 below/);
 assert.doesNotMatch(html,/Full calendar months|Later spending may be missing/);
});

test('late-only months qualify the headline and use the same denominator as category details',()=>{
 const run=reviewFixture([
  ['05-02','Groceries',100],['04-01','Groceries',100],['03-20','Groceries',400],['02-20','Groceries',400]
 ]);
 assert.match(run('snapshotReview()'),/reviewHeadline[^]*2 of 3 prior months as \$0[^]*after day 2[^]*\$66\.67 above the \$33\.33 average/);
 assert.equal(run("compare('Groceries').average"),33.33);
 assert.equal(run("compare('Groceries').delta"),66.67);
});

test('comparison changes restore open disclosures and focus and keep hidden amounts out of the status',()=>{
 const run=reviewFixture([['05-02','Dining',25]]);
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(html,/<\/main>\s*<div id="comparisonStatus"[^>]*role="status"/);
 run(`page='Insights';demo=false;
  const groups=[{},{}],trigger={closest:()=>groups[1]};
  const restored=[{id:'reviewLog'},{id:'reviewCategories'}];
  let focus=-1;
  const queries={
   '.periods':groups,
   '.monthlyReview details[open]':restored.map(d=>({id:d.id})),
   '.monthlyReview details':restored,
   '.periods [aria-pressed=true]':groups.map((_,i)=>({focus:()=>focus=i}))
  };
  main.querySelectorAll=q=>queries[q]||[];
  main.querySelector=q=>q==='.reviewHeadline'?{textContent:'$25.00 above average.'}:main;
  changeWindow(6,trigger);`);
 assert.equal(run('restored.every(d=>d.open)&&focus===1'),true);
 assert.match(run('comparisonStatus.textContent'),/prior 6 months.*\$25\.00/);
 assert.equal(run('hidden=true;changeWindow(12,trigger);comparisonStatus.textContent'),'Comparing the prior 12 months.');
 assert.equal(run('render();comparisonStatus.textContent'),'');
});

test('a late-only baseline is flagged and averages round after combining categories',()=>{
 const run=reviewFixture([['03-19','Housing',500],['05-04','Dining',20]]);
 assert.match(run('snapshotReview()'),/No prior spending records through day 4/);
 assert.doesNotMatch(run('snapshotReview()'),/above the|Change from average/);
 run("for(const category of ['Social','Dining'])state.transactions.push({date:'2032-04-01',category,amount:.01,account:'Card'})");
 assert.match(run('snapshotReview()'),/\$19\.99 above the \$0\.01 average/);
 assert.match(run('snapshotReview()'),/1 of 2 prior months as \$0/);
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
