const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
require('../forecast.js');
const source=fs.readFileSync(require.resolve('../patterns.js'),'utf8');
function build(transactions,lookback=3){
 const ctx=vm.createContext({
  state:{transactions},month:'2032-02',today:'2032-02-11',lookback,
  add:Forecast.monthAdd,expenses:['Dining','Bills'],color:{Dining:'red',Bills:'blue'},
  esc:s=>s,mName:d=>d,money:(n,c)=>'$'+n.toFixed(c?2:0)
 });
 vm.runInContext(source,ctx);
 return {months:ctx.patternMonths(),heat:ctx.patternPanel(),cash:ctx.cashPanel()};
}
const tx=(date,category,amount)=>({date,category,amount});
test('monthly charts distinguish gaps, missing deposits and recorded zeros',()=>{
 const {months,heat,cash}=build([
  tx('2031-11-30','Income',-600),
  tx('2031-12-07','Transfers',25),tx('2031-12-14','Investments',10),
  tx('2032-01-31','Dining',2),tx('2032-01-31','Dining',-2),
  tx('2032-02-01','Income',-150),tx('2032-02-11','Bills',45.01),
  tx('2032-02-12','Bills',10),tx('2032-02-28','Income',-100)
 ]);
 assert.deepEqual(Array.from(months,r=>[r.month,r.income,r.spend,r.difference]),[
  ['2031-11',60000,null,null],['2031-12',null,null,null],['2032-01',null,0,null],['2032-02',15000,4501,10499]
 ]);
 assert.match(heat,/data-val="Dining\|2032-01"/);
 assert.doesNotMatch(heat,/data-val="Dining\|2031-11"/);
 assert.match(cash,/data-act="flow" data-val="2031-11"/);
 assert.doesNotMatch(cash,/data-val="2031-12"/);
 assert.match(cash,/Difference \$104\.99/);
});
test('net refunds and negative income are signed, bounded and clickable across five years',()=>{
 const {months,heat,cash}=build([tx('2027-02-11','Dining',-0.1),tx('2032-01-09','Income',12)],60);
 assert.equal(months.length,61);
 assert.equal(months[0].spend,-10);
 assert.equal(months.at(-2).income,-1200);
 assert.match(heat,/pat-credit/);
 assert.match(cash,/pat-negative/);
 assert.doesNotMatch(heat+cash,/NaN|Infinity|height:-/);
});
test('records outside the period and transfers are ignored, income-only charts omit the heatmap',()=>{
 const {cash,heat}=build([tx('2031-10-31','Dining',600),tx('2032-02-01','Transfers',500)]);
 assert.equal(cash+heat,'');
 const deposits=build([tx('2032-01-01','Income',-800)]);
 assert.equal(deposits.heat,'');
 assert.match(deposits.cash,/Spending missing/);
});
