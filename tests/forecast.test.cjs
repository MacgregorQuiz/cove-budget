const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../forecast.js');
const { project, monthAdd, history } = globalThis.Forecast;

test('annual fund schedules catch up, include the due month and repeat in exact cents',()=>{
 const fund={id:'f',amount:1000.01,saved:400,start:'2031-11',due:'2032-01'};
 const state={cash:10000,funds:[fund]};
 const before=structuredClone(state);
 const rows=project(state,'2031-10',28);
 assert.deepEqual(rows.slice(0,4).map(r=>r.funds),[0,200,200.01,200]);
 assert.equal(rows[3].cash,9399.99);
 assert.equal(rows[15].cash,8399.98);
 assert.equal(rows[27].cash,7399.97);
 assert.equal(Forecast.fundMonth(fund,'2032-02').opening,0);
 assert.equal(Forecast.fundMonth(fund,'2033-01').balance,1000.01);
 assert.equal(Forecast.fundMonth({...fund,saved:1000.01},'2031-12').reserve,0);
 assert.equal(Forecast.fundMonth({...fund,due:'2031-11'},'2031-11').reserve,600.01);
 assert.deepEqual(project(state,'2032-12',3).map(r=>r.funds),rows.slice(14,17).map(r=>r.funds));
 assert.deepEqual(state,before);
});

test('annual payments only offset the selected fund once per renewal',()=>{
 const state={funds:[{id:'a',amount:100,due:'2032-01'}]};
 const rows=[['2032-01',70],['2032-01',50],['2032-02',50],['2033-01',120],['2033-01',-10]]
  .map(([m,amount])=>({date:m+'-03',category:'Bills',fundId:'a',amount}));
 assert.deepEqual(Forecast.regularExpenses(state,rows).map(r=>r.amount),[0,20,50,20,-10]);
});

test('five-year cash reconciles to independently calculated cents across year boundaries',()=>{
  const state={salary:48000,rate:75,bonus:1000,bonusMonth:2,bonusRate:60,cash:1000,
    budgets:{Housing:1800,Bills:600},goals:[{target:600,deadline:'2031-02-21'}]};
  const rows=project(state,'2030-12',60,{trial:{amount:1800.01,month:'2030-12',cadence:'annual'}});
  // $600 monthly surplus, $200 for the first three months, five February bonuses and five December bills.
  for(let i=0;i<60;i++){
    const expected=100000+60000*(i+1)-20000*Math.min(3,i+1)
      +60000*Math.floor((i+10)/12)-180001*(1+Math.floor(i/12));
    assert.equal(Math.round(rows[i].cash*100),expected,rows[i].month);
  }
  assert.equal(rows.at(-1).cash,30399.95);
});

test('unusable history falls back to budgets and credits never manufacture cash',()=>{
  const state={budgets:{Dining:40},transactions:[{date:'2030-12-01',category:'Shopping',amount:-100}]};
  const run=()=>project(state,'2031-01',12,{spending:'history'});
  assert.equal(run().at(-1).cash,-480);
  state.transactions.push({date:'2030-12-02',category:'Health',amount:110});
  state.events=[{type:'benefit',month:'2031-01',amount:100,monthly:50,confirmed:true}];
  assert.equal(run()[0].benefit,10);
  assert.equal(run()[0].spend,0);
  assert.equal(run()[11].cash,-20);
});

test('take-home rounds decimal percentage ties to the nearest cent',()=>{
  const state={salary:410,rate:50.05,bonus:410,bonusMonth:1,bonusRate:50.05};
  const run=project(state,'2031-01',12);
  assert.equal(run[0].bonus,205.21);
  assert.equal(run.at(-1).cash,410.42);
});

test('include logged savings once, reserve only outstanding amounts and keep later targets intact',()=>{
  const state={cash:1000,budgets:{Dining:600},goals:[
    {id:'trip',target:300,saved:60,deadline:'2031-03-01'},
    {id:'fund',type:'investment',target:0,monthly:75,saved:150},
    {id:'done',target:100,saved:100,deadline:'2031-01-01'}
  ],progress:{entries:[['trip',60],['fund',90],['done',100]].map(([goal,amount])=>({goal,amount,date:'2031-01-04'}))}};
  state.progress.entries.push({goal:'fund',date:'2030-12-01',amount:60});
  const run=project(state,'2031-01',3);
  assert.deepEqual(run[0].contributions.map(c=>c.amount),[40,0,0]);
  assert.deepEqual(run.map(r=>r.goals),[200,100,100]);
  assert.deepEqual(run.map(r=>r.investment),[90,75,75]);
  assert.equal(run[0].cash,110);
});

test('a trial expense hits cash in the due month and repeats on schedule only',()=>{
  const state={cash:2000,budgets:{Bills:10}};
  const trial={month:'2031-01',amount:120.01,cadence:'annual'};
  const run=cadence=>project(state,'2030-12',14,{trial:{...trial,cadence}});
  assert.deepEqual(run('annual').filter(r=>r.spend>10).map(r=>r.month),['2031-01','2032-01']);
  assert.equal(run('annual').at(-1).cash,1619.98);
  assert.equal(run('once').at(-1).cash,1739.99);
  assert.equal(run('monthly').at(-1).cash,299.87);
  assert.equal(project(state,'2030-12',14).at(-1).cash,1860);
});

test('backtest predicts only from earlier months, skips gaps and measures absolute error',()=>{
  const state={transactions:[['10',100],['11',300],['12',120]].map(([m,amount])=>({date:'2030-'+m+'-01',amount,category:'Other'}))};
  state.transactions.push({date:'2031-01-01',amount:9000},{date:'2030-09-01',amount:10,category:'Transfers'});
  const check=Forecast.backtest(state,'2031-01');
  assert.deepEqual(check.rows,[
    {month:'2030-11',estimate:100,actual:300},
    {month:'2030-12',estimate:200,actual:120}
  ]);
  assert.equal(check.error,140);
  assert.equal(Forecast.backtest(state,'2030-11').error,null);
});

test('calendar boundaries do not depend on day or timezone', () => {
  assert.equal(monthAdd('2025-12', 1), '2026-01');
  assert.equal(monthAdd('2025-01', -14), '2023-11');
  assert.equal(monthAdd('2024-02', 24), '2026-02');
  assert.throws(() => monthAdd('2025-13', 1), RangeError);
  assert.throws(() => project({}, '2025-01', -1), RangeError);
});

test('gross and net bonuses are separated, annual bonuses repeat, optional events can be removed', () => {
  const state = {
    salary: 60000, rate: 75, bonus: 5000, bonusMonth: 2, bonusRate: 55,
    budgets: { Housing: 800, Dining: 200 }, cash: 500,
    events: [
      { type: 'promotion', month: '2025-03', amount: 84000 },
      { type: 'bonus', month: '2025-02', amount: 1000 },
      { type: 'raise', month: '2025-02', amount: 10 },
      { type: 'bonus', month: '2024-12', amount: 8000 }
    ]
  };
  const before = structuredClone(state);
  const run = project(state, '2025-01', 14);
  assert.deepEqual(run[0], {
    month: '2025-01', gross: 5000, baseNet: 3750, bonus: 0, net: 3750, spend: 1000,
    spendBeforeBenefit: 1000, benefit: 0, bonusGross: 0,
    goals: 0, investment: 0, free: 2750, cash: 3250, contributions: [], annualSalary: 60000
  });
  assert.equal(run[1].gross, 11500);
  assert.equal(run[1].bonusGross, 6000);
  assert.equal(run[1].bonus, 3300);
  assert.equal(run[1].net, 7425);
  assert.equal(run[1].cash, 9675);
  assert.equal(run[2].annualSalary, 84000);
  assert.equal(run[13].bonus, 2750);
  const without = project(state, '2025-01', 3, { events: false });
  assert.equal(without[1].net, 6500);
  assert.equal(without[2].annualSalary, 60000);
  assert.equal(project(state, '2025-04', 1)[0].annualSalary, 84000);
  assert.deepEqual(state, before);
});

test('one-time ranges apply exactly once, with fixed and annual bonuses in every scenario', () => {
  const state = {
    salary: 12000, rate: 80, bonusMonth: 1, bonus: 500, bonusRate: 60,
    events: [
      { type: 'bonus', month: '2034-01', amount: 7000, high: 9000 },
      { type: 'bonus', month: '2034-01', amount: 1000 }
    ]
  };
  const before = structuredClone(state);
  const run = project(state, '2033-01', 25);
  assert.deepEqual(run.filter(r => r.bonusGross).map(r => [r.month, r.bonusGross]),
    [['2033-01', 500], ['2034-01', 9500], ['2035-01', 500]]);
  for (const [bonusCase, range] of [['low', 7000], ['mid', 8000], ['high', 9000], ['none', 0]]) {
    const [row] = project(state, '2034-01', 1, { bonusCase });
    assert.equal(row.bonusGross, range + 1500);
    assert.equal(row.gross, row.bonusGross + 1000);
    assert.equal(row.bonus, row.bonusGross * 0.6);
    assert.equal(row.net, row.bonus + 800);
  }
  assert.equal(project(state, '2034-01', 1, { events: false, bonusCase: 'high' })[0].bonusGross, 500);
  assert.equal(project(state, '2034-02', 1)[0].bonusGross, 0);
  assert.deepEqual(state, before);
});

test('estimated gym credit requires opt-in and only offsets spending, with a final partial month', () => {
  const state = {
    salary: 12000, rate: 80, budgets: { Health: 150, Dining: 40 },
    events: [{ type: 'benefit', month: '2033-03', amount: 500, monthly: 110.25, confirmed: false }]
  };
  const before = structuredClone(state);
  const base = project(state, '2033-02', 7);
  const optIn = project(state, '2033-02', 7, { includeEstimatedBenefit: true });
  assert.ok(base.every(r => r.benefit === 0 && r.spend === 190));
  assert.deepEqual(optIn.map(r => r.benefit), [0, 110.25, 110.25, 110.25, 110.25, 59, 0]);
  for (const r of optIn) {
    assert.equal(r.spendBeforeBenefit, 190);
    assert.equal(r.spend, 190 - r.benefit);
    assert.equal(r.gross, 1000);
    assert.equal(r.net, 800);
    assert.equal(r.free, 610 + r.benefit);
  }
  assert.equal(optIn[6].cash - base[6].cash, 500);
  assert.deepEqual(state, before);
  state.events[0].confirmed = true;
  assert.deepEqual(project(state, '2033-02', 7), optIn);
  assert.deepEqual(project(state, '2033-02', 7, { events: false, includeEstimatedBenefit: true }), base);
});

test('benefit uses the remaining amount at projection start and stops after twelve months from availability', () => {
  const event = { type: 'benefit', month: '2033-03', amount: 500, monthly: 50, confirmed: true };
  const state = { budgets: { Health: 30, Dining: 50 }, events: [event] };
  const run = project(state, '2033-02', 14);
  assert.deepEqual(run.map(r => r.benefit), [0, ...Array(12).fill(30), 0]);
  assert.equal(project(state, '2034-03', 1)[0].benefit, 0);
  event.amount = 45;
  assert.deepEqual(project(state, '2033-12', 3).map(r => r.benefit), [30, 15, 0]);
});

test('health spending caps the credit in both historical and budget projections', () => {
  const state = {
    budgets: { Health: 75, Dining: 40 },
    events: [{ type: 'benefit', month: '2033-03', amount: 500, monthly: 100, confirmed: true }],
    transactions: [
      { date: '2033-01-03', category: 'Health', amount: 90 },
      { date: '2033-01-04', category: 'Health', amount: -10 },
      { date: '2033-02-03', category: 'Dining', amount: 100 }
    ]
  };
  const prior = () => project(state, '2033-03', 1, { spending: 'history' })[0];
  assert.equal(project(state, '2033-03', 1)[0].benefit, 75);
  assert.equal(prior().benefit, 40);
  assert.equal(prior().spend, 50);
  state.transactions = state.transactions.slice(-1);
  assert.equal(prior().benefit, 0);
  state.transactions = [];
  assert.equal(prior().benefit, 75);
  delete state.budgets.Health;
  assert.equal(prior().benefit, 0);
});

test('overlapping benefits share a single gym bill and draw the oldest available balance first', () => {
  const state = {
    budgets: { Health: 150 },
    events: [
      { type: 'benefit', month: '2033-04', amount: 150, monthly: 90, confirmed: true },
      { type: 'benefit', month: '2033-03', amount: 100, monthly: 60, confirmed: true }
    ]
  };
  const credits = () => project(state, '2033-03', 5).map(r => r.benefit);
  assert.deepEqual(credits(), [60, 90, 90, 10, 0]);
  state.budgets.Health = 70;
  assert.deepEqual(credits(), [60, 70, 70, 50, 0]);
});

test('reconciles annual gross and take-home to the cent', () => {
  const state = { salary: 50000, rate: 73.25 };
  const run = project(state, '2025-10', 12);
  assert.equal(run.reduce((n, row) => n + Math.round(row.gross * 100), 0), 5000000);
  assert.equal(run[11].cash, 36625);
});

test('allocations include the deadline month, cap at the target and reveal funding gaps', () => {
  const state = {
    cash: 200, goals: [
      { id: 1, type: 'travel', target: 200, saved: 100, deadline: '2026-02-10' },
      { id: 2, type: 'savings', target: 300, saved: 45, monthly: 200, deadline: '2026-05-01' },
      { id: 3, type: 'investment', monthly: 50, target: 0 },
      { id: 4, type: 'investment', monthly: 50, target: 500, deadline: '2025-12-15' },
      { id: 5, type: 'travel', target: 400, saved: 50, monthly: 100, deadline: '2025-11-02' },
      { id: 6, type: 'savings', target: 500, saved: 501, deadline: '2026-01-08' }
    ]
  };
  const before = structuredClone(state);
  const run = project(state, '2025-12', 4);
  assert.deepEqual(run.map(r => r.goals), [233.33, 88.34, 33.33, 0]);
  assert.deepEqual(run.map(r => r.investment), [100, 50, 50, 50]);
  assert.deepEqual(run[1].contributions[1], { id: 2, amount: 55 });
  assert.equal(run[3].cash, -405);
  assert.deepEqual(state, before);
});

test('averages prior three months with spending, offsets refunds, excludes transfers and incomplete month', () => {
  const state = {
    budgets: { Dining: 500 },
    transactions: [
      ['2024-09-30', 'Dining', 10000], ['2024-10-01', 'Dining', 200],
      ['2024-11-12', 'Income', -900], ['2024-11-12', 'Investments', 900],
      ['2024-12-15', 'Transfers', 1000], ['2024-12-02', 'Dining', -20],
      ['2024-12-24', 'Shopping', 80], ['2025-01-01', 'Dining', 300]
    ].map(([date, category, amount]) => ({ date, category, amount }))
  };
  assert.deepEqual(history(state, '2025-01'), {
    months: ['2024-10', '2024-12'], average: 130, byCategory: { Dining: 90, Shopping: 40 }
  });
  assert.equal(project(state, '2025-01', 2, { spending: 'history' })[1].spend, 130);
  assert.equal(project(state, '2025-01', 1)[0].spend, 500);
  assert.equal(project(state, '2024-05', 1, { spending: 'history' })[0].spend, 500);
});
