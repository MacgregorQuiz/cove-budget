'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path');
function app(){
 const node=()=>({innerHTML:'',textContent:'',dataset:{},style:{setProperty(){}},classList:{toggle(){},add(){},remove(){}},addEventListener(){},querySelector:()=>null,querySelectorAll:()=>[],setAttribute(){}}),nodes={};
 const ctx=vm.createContext({console,crypto:globalThis.crypto,structuredClone,TextEncoder,TextDecoder,URL,Intl,setTimeout:()=>0,clearTimeout(){},addEventListener(){},
  document:{querySelector:s=>nodes[s]||=node(),querySelectorAll:()=>[],getElementById:()=>null,addEventListener(){},hidden:false}});
 ctx.globalThis=ctx;
 const root=path.join(__dirname,'..');
 for(const [,f] of fs.readFileSync(path.join(root,'index.html'),'utf8').matchAll(/<script defer src="([^"]+)"/g))vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),ctx,{filename:f});
 const run=c=>vm.runInContext(c,ctx);
 run("today='2026-05-20';current='2026-05';month=current;demo=false;state=blank()");
 return {run,json:c=>JSON.parse(run(`JSON.stringify(${c})`))};
}
const A=app(),debt=(id,cents,apr,pay)=>({id,name:id,cents,apr,pay});
const plan=(d,s)=>A.json(`Path.run(${JSON.stringify(d)},${JSON.stringify(s||{})})`);

test('minimum payments match the existing single-debt payoff estimate',()=>{
 for(const [c,apr,pay] of [[384055,20.99,12000],[924000,6.45,18000],[100000,0,30000],[5000,19.99,10000]]){
  const old=A.json(`Wealth.payoff(${c/100},${apr},${pay/100})`),r=plan([debt('a',c,apr,pay)],{roll:false});
  assert.equal(r.months,old.months);assert.equal(r.interest,Math.round(old.interest*100));assert.equal(r.done,true);
 }
});
test('every dollar paid is either balance or interest, and cleared payments roll on',()=>{
 const d=[debt('card',300000,21,10000),debt('loan',500000,6,15000)];
 for(const order of ['rate','size']){
  const r=plan(d,{extra:20000,order});
  assert.equal(r.months*45000-r.spare,800000+r.interest);
  for(let i=1;i<r.points.length;i++)assert(r.points[i]<=r.points[i-1]);
 }
 assert(plan(d,{extra:20000}).months<plan(d,{roll:false}).months);
});
test('highest rate first never costs more interest than smallest first',()=>{
 const d=[debt('small',80000,5,4000),debt('big',600000,24,16000)],a=plan(d,{extra:10000,order:'rate'}),b=plan(d,{extra:10000,order:'size'});
 assert.equal(a.debts[0].id,'big');assert.equal(b.debts[0].id,'small');assert(a.interest<b.interest);
});
test('payments below the interest never promise a date',()=>{
 const r=plan([debt('a',1000000,30,10000)]);
 assert.equal(r.done,false);assert.equal(r.debts[0].month,null);assert.equal(r.months,600);
});
test('after the last debt, the same payment is invested and compounds',()=>{
 const j=A.json(`Path.journey([],{extra:10000,rate:6},40)`),i=.06/12,n=480;
 assert(Math.abs(j.points.at(-1).value-10000*(((1+i)**n-1)/i))<300);assert.equal(j.points.at(-1).put,n*10000);
 const k=A.json(`Path.journey([{id:'a',cents:100000,apr:0,pay:20000}],{extra:5000,rate:6},5)`);
 assert.equal(k.plan.months,4);assert.equal(k.points[3].value,0);assert.equal(k.points[4].debt,0);assert.equal(k.points[5].put,25000);
});
test('the plan reads consumer debts, sets aside missing details and leaves mortgages out',()=>{
 A.run(`state=blank();state.wealth=Wealth.validate({accounts:[
  {id:'v',name:'Visa',kind:'card',apr:20,payment:100,balances:[{date:'2026-01-01',amount:1500},{date:'2026-05-01',amount:1000}]},
  {id:'s',name:'Student loan',kind:'loan',apr:null,payment:50,balances:[{date:'2026-05-01',amount:900}]},
  {id:'h',name:'Home',kind:'mortgage',apr:4,payment:1500,balances:[{date:'2026-05-01',amount:300000}]}]},today)`);
 const o=A.json('Path.owed()');
 assert.deepEqual(o.ready.map(d=>d.id),['v']);assert.deepEqual(o.missing.map(d=>d.id),['s']);assert.equal(o.mortgage,true);
 const html=A.run('Path.view()');assert.match(html,/Needs a rate or payment/);assert.match(html,/Mortgages are left out/);assert.match(A.run('Path.teaser()'),/Debt-free by/);
 assert(A.run('Path.sooner(100).months')>0);
});
test('paying debt earns florins once, capped by week, and re-borrowing earns nothing',()=>{
 const earned=b=>A.run(`state=blank();state.wealth={accounts:[{id:'v',name:'V',kind:'card',apr:20,payment:50,balances:${JSON.stringify(b.map(([date,amount])=>({date,amount})))}}]};Florence.purse(state,today).saved`);
 assert.equal(earned([['2026-05-01',1000]]),0);
 assert.equal(earned([['2026-05-01',1000],['2026-05-05',900]]),10);
 assert.equal(earned([['2026-05-01',1000],['2026-05-05',900],['2026-05-12',1000],['2026-05-19',900]]),10);
 assert.equal(earned([['2026-05-01',5000],['2026-05-05',100]]),50);
});
test('each purchase counts as one habit, and memberships and bills do not',()=>{
 const k=(description,category)=>A.run(`Habits.kind(${JSON.stringify({description,category})})`);
 assert.equal(k('AMZN Mktp CA*2X4','Shopping'),'amazon');assert.equal(k('Amazon.ca','Groceries'),'amazon');
 assert.equal(k('Amazon Prime','Bills'),'');assert.equal(k('Amazon.ca Prime Member','Shopping'),'');
 assert.equal(k('LCBO #22','Social'),'drinks');assert.equal(k('Tim Hortons','Dining'),'dining');assert.equal(k('Uniqlo','Shopping'),'');
 assert.equal(k('Amazon payroll','Income'),'');
});
test('habits compare the same days and never call unrecorded days gold',()=>{
 A.run(`rows=[['2026-02-20','Rent','Housing',1000],['2026-03-04','Cafe','Dining',40],['2026-03-25','Cafe','Dining',60],['2026-04-04','Cafe','Dining',20],
  ['2026-05-02','LCBO','Social',30],['2026-05-06','Cafe','Dining',50],['2026-05-06','Cafe refund','Dining',-10],['2026-05-10','Loblaws','Groceries',80]].map(([date,description,category,amount])=>({date,description,category,amount}))`);
 const r=A.json('Habits.read(rows,today)');
 assert.equal(r.cut,10);assert.equal(r.quiet,8);assert.equal(r.streak,4);
 assert.equal(r.kinds.dining.spent,4000);assert.equal(r.kinds.dining.count,1);assert.equal(r.months,2);
 assert.equal(r.kinds.dining.before,3000);assert.equal(r.kinds.dining.usual,6000);
 const old=A.json(`Habits.read(rows.filter(t=>t.date<'2026-05'),today)`);assert.equal(old.fresh,false);assert.equal(old.quiet,0);
});
test('the budget builder holds needs, trims wants and changes nothing until applied',()=>{
 A.run(`state=blank();state.salary=60000;state.rate=75;state.budgets.Housing=1500;state.transactions=[2,3,4].flatMap(m=>[['Rent','Housing',1200],['Shop','Groceries',403],['Cafe','Dining',400],['Bar','Social',200],['Amazon.ca','Shopping',100]].map(([description,category,amount],i)=>({id:m+'-'+i,date:'2026-0'+m+'-0'+(i+1),description,category,amount,account:'A'})))`);
 const before=A.run('JSON.stringify(state)'),d=A.json('Builder.read(state,current)');
 assert.equal(d.income,3750);assert.equal(d.usual.Housing,1500);assert.equal(d.amazon,100);assert.equal(d.months.length,3);
 const s=A.json("Builder.suggest(Builder.read(state,current).usual,'steady')");
 assert.deepEqual([s.Housing,s.Groceries,s.Dining,s.Social,s.Shopping],[1500,405,300,150,75]);
 assert.equal(A.run('JSON.stringify(state)'),before);
});
test('settings survive saving, older plans open, and damaged values are refused',()=>{
 const full=A.json(`validate({...blank(),path:{extra:120.5,order:'size',rate:5,junk:1},habits:{caps:{dining:200,drinks:0,amazon:50},waits:[{id:'w1',name:' Lamp ',amount:40,date:'2026-05-01',until:'2026-05-03',outcome:'',closed:'',x:1}]}},true)`);
 assert.deepEqual(full.path,{extra:120.5,order:'size',rate:5});assert.equal(full.habits.waits[0].name,'Lamp');assert.equal('x' in full.habits.waits[0],false);
 assert.deepEqual(A.json("(()=>{const p=blank();delete p.path;delete p.habits;const v=validate(p);return [v.path,v.habits.waits]})()"),[{extra:0,order:'rate',rate:6},[]]);
 for(const bad of ["Path.validate({extra:-1,order:'rate',rate:6})","Path.validate({extra:1,order:'constructor',rate:6})","Path.validate({extra:1,order:'rate',rate:60})","Habits.validate({caps:{dining:1},waits:[]})","Habits.validate({caps:{dining:1,drinks:1,amazon:1},waits:[{id:'a',name:'x',amount:0}]})"])assert.throws(()=>A.run(bad));
});
test('names from the plan are escaped on the new pages',()=>{
 A.run(`state=blank();state.wealth={accounts:[{id:'v',name:'<img src=x>',kind:'card',apr:20,payment:50,balances:[{date:'2026-05-01',amount:900}]}]};state.habits.waits=[{id:'w',name:'<b>x</b>',amount:5,date:'2026-05-01',until:'2026-05-03',outcome:'',closed:''}]`);
 for(const html of [A.run('Path.view()'),A.run('Path.perspective(50)'),A.run('Habits.view()')])assert.doesNotMatch(html,/<img src=x>|<b>x<\/b>/);
});
