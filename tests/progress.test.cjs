'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
require('../progress.js');
require('../vault.js');
const plan=()=>({
 progress:Progress.blank(),goals:[{id:'a',saved:20,target:100}],budgets:{Social:100},
 wealth:{accounts:[]},transactions:[]
});
test('weekly check-ins reset on Toronto Mondays and preserve a streak while the current week is open',()=>{
 const s=plan();
 s.progress.weeks=['2030-12-23','2030-12-30'].map(start=>({start,review:true,limit:null}));
 assert.equal(Progress.monday('2031-01-05'),'2030-12-30');
 const x=Progress.score(s,'2031-01-06');
 assert.equal(x.streak,2);assert.equal(x.currentWeek.review,false);
 assert.equal(Progress.score(s,'2031-01-13').streak,0);
 assert.equal(Progress.score(s,'2031-01-13').xp,x.xp);
});
test('a savings log changes only goal progress, earns one bonus each week and can be reversed to the cent',()=>{
 const s=plan(),date='2031-01-07',before=JSON.stringify(s);
 Progress.log(s,'a',4.99,date,'b');
 assert.equal(Progress.score(s,date).xp,40);
 assert.equal(Progress.milestones(s.goals[0]).gap,.01);
 Progress.log(s,'a',.01,date,'c');
 assert.equal(Progress.score(s,date).xp,50);
 assert.equal(Progress.score(s,date).milestoneCount,1);
 assert.equal(s.goals[0].saved,25);
 Progress.log(s,'a',75,'2031-01-13','d');
 assert.equal(Progress.score(s,'2031-01-13').xp,100);
 assert.equal(Progress.score(s,'2031-01-13').level,2);
 assert.equal(Progress.milestones(s.goals[0]).done,true);
 assert.equal(s.transactions.length,0);
 for(const id of ['d','c','b'])Progress.undo(s,id);
 assert.equal(JSON.stringify(s),before);
});
test('invalid values, excess amounts and duplicate entries are rejected without mutating progress',()=>{
 const s=plan(),date='2031-06-15';
 for(const a of [0,-1,NaN,.001,80.01,Infinity])assert.throws(()=>Progress.log(s,'a',a,date,'b'));
 assert.throws(()=>Progress.log(s,'a',5,'2031-02-30','b'));
 assert.deepEqual(s,plan());
 Progress.log(s,'a',5,date,'b');
 assert.throws(()=>Progress.log(s,'a',10,date,'b'));
 assert.equal(s.goals[0].saved,25);
 assert.equal(Progress.milestones({target:0,saved:220}).count,0);
});
test('weekly focus uses category refunds and current week only and leaves monthly budgets intact',()=>{
 const s=plan();
 s.progress.weeks=[{start:'2031-01-06',limit:{category:'Social',amount:55},review:true}];
 s.transactions=[['05',50],['06',55],['07',-7],['08',20],['07',100,'Transfers']]
  .map(([d,amount,category='Social'])=>({date:'2031-01-'+d,amount,category}));
 assert.equal(Progress.focus(s,'2031-01-07').remaining,7);
 assert.equal(Progress.focus(s,'2031-01-08').remaining,-13);
 assert.equal(Progress.focus(s,'2031-01-13'),null);
 assert.equal(Progress.score(s,'2031-01-08').historyXP,20);
 s.progress.weeks[0].limit.amount=70;
 assert.equal(Progress.score(s,'2031-01-08').historyXP,20);
 assert.equal(s.budgets.Social,100);
});
test('progress validation checks dates, identifiers, monetary fields and duplicates',()=>{
 assert.deepEqual(Progress.validate(),Progress.blank());
 const w={start:'2031-01-06',limit:null,review:true};
 for(const weeks of [[w,w],[{...w,start:'2031-01-07'}],[{...w,limit:{category:'Income',amount:20}}],[{...w,review:1}]])
  assert.throws(()=>Progress.validate({...Progress.blank(),weeks}));
 assert.throws(()=>Progress.validate({...Progress.blank(),entries:[{id:'<',date:'2031-01-06',goal:'a',amount:5}]}));
});
function app(){
 const e={addEventListener(){},querySelector(){return e},querySelectorAll(){return []},close(){},scrollIntoView(){}};
 const c=vm.createContext({document:e,window:{scrollTo(){}},crypto:require('node:crypto').webcrypto,location:{hash:''},TextEncoder,TextDecoder});
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 for(const [,src] of html.matchAll(/<script defer src="([^"]+)"/g))vm.runInContext(fs.readFileSync(require.resolve('../'+src),'utf8'),c);
 vm.runInContext(`function sample(){
  const s=blank();
  s.goals=['A','B'].map(name=>({id:uid(),name,type:'savings',saved:15,target:100,monthly:5,deadline:'2035-01-01'}));
  s.transactions=[{id:uid(),date:today,description:'Test',account:'X',category:'Social',amount:15}];
  s.budgets.Social=100;
  return s
 }state=sample();demo=false`,c);
 return src=>vm.runInContext(src,c)
}
test('legacy plan migration, stable goal IDs and progress survive an encrypted backup round trip',async()=>{
 const run=app();
 const sample=JSON.parse(run("const older=sample();delete older.progress;delete older.goals[0].id;state=validate(older);state.progress.pin=state.goals[0].id;Progress.log(state,state.goals[0].id,1.05,today,'samplelog');JSON.stringify(state)"));
 const pass='synthetic goal test';
 const vault=await Vault.create(pass);
 const backup=await Vault.seal(vault,sample);
 assert.ok(!JSON.stringify(backup).includes('samplelog'));
 const saved=await Vault.open(backup,pass);
 const reopened=JSON.parse(run('state=validate('+JSON.stringify(saved.data)+');JSON.stringify(state)'));
 assert.deepEqual(reopened.goals,sample.goals);
 assert.deepEqual(reopened.progress,sample.progress);
 assert.equal(reopened.progress.pin,reopened.goals[0].id);
 assert.equal(run("location.hash='#progress';reportShortcut();page"),'Progress');
 assert.doesNotMatch(run("overview()+goals()+Progress.view()"),/undefined|Infinity|NaN/);
});
test('monthly bars show earlier months in full while the average matches the current cutoff',()=>{
 const run=app();
 const rows=[['2031-01-01',80],['2031-01-19',20],['2031-03-01',90],['2031-03-02',-5],['2031-03-10',160],['2031-03-02',120,'Investments'],['2031-03-01',55,'Transfers']]
  .map(([date,amount,category='Dining'])=>({date,amount,category}));
 const chart=n=>JSON.parse(run("JSON.stringify(Home.series("+JSON.stringify(rows)+",'2031-03','2031-03-05',"+n+"))"));
 assert.deepEqual(chart(3).map(p=>p.amount),[100,null,85]);
 assert.equal(chart(3).at(-1).average,80);
 assert.equal(chart(1).at(-1).average,80);
 assert.equal(chart(1).at(-1).count,1);
 assert.equal(chart(1).at(-1).amount,85);
 assert.equal(chart(1)[1].amount,90);
 assert.equal(chart(36).length,36);
});
test('editing another goal or removing the pinned goal leaves unrelated records in place',()=>{
 const run=app();
 run("const first=state.goals[0],second=state.goals[1];Progress.log(state,second.id,10,today,'test');Progress.forget(first.id)");
 assert.equal(run("state.progress.pin"),'');
 assert.equal(run("state.progress.entries.length"),1);
 assert.equal(run("state.progress.entries[0].goal===second.id"),true);
});
test('Overview stacks net expense categories to the cent and keeps gaps distinct from zero',()=>{
 const run=app();
 const rows=[['2031-01-01',2.99],['2031-01-26',-2.99],
  ['2031-03-01',12.12],['2031-03-01',5.56,'Social'],['2031-03-02',-0.22],
  ['2031-03-03',-6.57,'Social'],['2031-03-02',540,'Income'],['2031-03-04',12,'Transfers'],
  ['2031-03-04',5,'Investments'],['2031-03-10',7]]
  .map(([date,amount,category='Dining'],id)=>({id:String(id),date,amount,category,description:category,account:'Sample'}));
 run("today='2031-03-05';month=current='2031-03';state.transactions="+JSON.stringify(rows));
 const series=n=>JSON.parse(run('JSON.stringify(Home.series(state.transactions,month,today,'+n+'))'));
 const daily=series(1);
 assert.deepEqual(daily.map(p=>p.amount),[0,17.68,17.46,10.89]);
 for(const n of [1,3,6,12,36]){
  const points=series(n),last=points.at(-1);
  assert.deepEqual(Object.fromEntries(last.parts.map(p=>[p.name,p.cents])),{Social:-101,Dining:1190});
  for(const p of points)if(p.amount!==null){
   assert.equal(p.parts.reduce((a,v)=>a+v.cents,0),Math.round(p.amount*100));
  }
  if(n!==1)assert.deepEqual(points.slice(-3).map(p=>p.amount),[0,null,10.89]);
  run("Home.act('homeRange','"+n+"')");
  const html=run("Home.view()");
  assert.equal((html.match(/class="plain stackHit"/g)||[]).length,n===1?3:n);
  if(n===6){
   const axis=html.split('class="stackDates"')[1].split('</div>')[0];
   assert.equal((axis.match(/<small /g)||[]).length,6);
  }
  assert.match(html,/stackSide stackDown/);
  assert.match(html,/stackSide stackUp/);
  assert.match(html,/class="stackKey"/);
  assert.ok(html.includes('background:'+run('color.Dining')));
  assert.ok(html.includes('background:'+run('color.Social')));
  assert.doesNotMatch(html,/NaN|Infinity|homeWash/);
  if(n!==1)assert.match(html,/class="stackGap"/);
 }
 const masked=run("hidden=true;Home.view()");
 assert.match(masked,/Chart hidden/);
 assert.doesNotMatch(masked,/stackHit|stackTip|stackKey/);
});

test('full months include late rent, and the planned comparison replaces housing exactly once without writing',()=>{
 const run=app();
 const rows=[['2031-08-02',7,'Social'],['2031-08-18',41,'Dining'],
  ['2031-09-01',30,'Social'],['2031-09-17',1250,'Housing'],
  ['2031-10-01',-450,'Housing'],['2031-10-16',1250,'Housing'],['2031-10-21',-18,'Shopping'],
  ['2031-11-01',150,'Housing'],['2031-11-08',-150,'Housing'],['2031-11-12',400,'Dining'],
  ['2031-12-16',99,'Social'],['2031-12-17',1250,'Housing'],['2031-12-01',600,'Transfers']]
  .map(([date,amount,category],i)=>({id:String(i),date,amount,category,description:category,account:'Example'}));
 run("today='2031-12-16';month=current='2031-12';state.budgets.Housing=800;state.transactions="+JSON.stringify(rows));
 const original=run('JSON.stringify(state)');
 const actual=JSON.parse(run('const points=Home.series(state.transactions,month,today,6);JSON.stringify(points)'));
 assert.deepEqual(actual.map(p=>p.amount),[null,48,1280,782,400,99]);
 assert.equal(actual.at(-1).average,(7+30+800+400)/4);
 assert.deepEqual(actual.map(p=>p.housing),[null,null,125000,80000,0,null]);
 const plan=JSON.parse(run('JSON.stringify(Home.comparison(points,80000,false))'));
 assert.deepEqual(plan.points.map(p=>p.total),[null,848,830,782,1200,899]);
 assert.deepEqual(plan.categories,['Housing','Dining','Social','Shopping']);
 for(const p of plan.points.slice(1)){
  assert.deepEqual(p.parts[0],{name:'Housing',cents:80000});
  assert.equal(p.parts.filter(v=>v.name==='Housing').length,1);
  assert.equal(p.parts.reduce((a,v)=>a+v.cents,0),p.total*100);
 }
 assert.equal(plan.points[0].planned,false);
 assert.deepEqual(plan.points[0].parts,[]);
 assert.deepEqual(JSON.parse(run('JSON.stringify(points)')),actual);
 assert.deepEqual(JSON.parse(run('JSON.stringify(Home.comparison(points,0,false).points.map(p=>p.total))')),actual.map(p=>p.amount));
 assert.equal(run("Home.comparison(Home.series(state.transactions,'2031-09',today,1),80000,true).points[16].total"),30);
 assert.equal(run("Home.comparison(Home.series(state.transactions,'2031-09',today,1),80000,true).points[17].total"),1280);
 const html=run("Home.act('homeRange','6');Home.view()");
 assert.match(html,/Housing · plan/);
 assert.match(html,/Recorded housing <b>\$1,250\.00/);
 assert.match(html,/Recorded housing <b>\$0\.00/);
 assert.match(html,/Recorded housing <b>No entry/);
 assert.match(html,/tipLeft/);assert.match(html,/tipRight/);
 assert.match(html,/Recorded total \$1,280\.00/);
 assert.match(html,/data-slice="Housing"/);
 const detail=run("let panel='';modal=(title,body)=>{panel=body};Home.act('homePoint','2031-09');panel");
 assert.match(detail,/With planned housing/);
 assert.match(detail,/\$830\.00/);
 assert.match(detail,/Recorded total <b>\$1,280\.00/);
 assert.match(detail,/View daily chart/);
 const raw=run("Home.act('homeHousing','recorded');Home.view()");
 assert.doesNotMatch(raw,/Housing · plan|With planned housing/);
 assert.match(raw,/September 2031 · \$1,280\.00 · Housing \$1,250\.00/);
 assert.equal(run('JSON.stringify(state)'),original);
 const hidden=run("Home.act('homeHousing','plan');hidden=true;Home.view()");
 assert.doesNotMatch(hidden,/housingChoice|stackHit|monthPreview|stackTip|stackKey/);
});
