'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
globalThis.document??={addEventListener(){},querySelector:()=>null};
require('../progress.js');
require('../florence-scene.js');
require('../florence.js');
const plan=()=>({progress:Progress.blank(),goals:[{id:'a',saved:0,target:0}],budgets:{},wealth:{accounts:[]},transactions:[]});
const day='2031-01-08';

test('each place has a landmark in the scene, in order, and gets harder to reach',()=>{
 assert.deepEqual(Florence.PLACES.map(p=>p.key),FlorenceScene.SPOTS.map(s=>s.key));
 assert.equal(Florence.PLACES[0].need,0);
 Florence.PLACES.slice(1).forEach((p,i)=>assert.ok(p.need>Florence.PLACES[i].need,p.key));
 for(const p of Florence.PLACES)assert.ok(p.name&&p.line&&p.note&&/^\d{4}$/.test(p.year));
});
test('a new plan starts with the workshop open and the next place in sight',()=>{
 const s=plan();s.goals=[];const p=Florence.purse(s,day);
 assert.equal(p.florins,0);assert.equal(p.open,1);assert.equal(p.next.key,'niccolo');assert.equal(p.togo,30);assert.equal(p.percent,0);assert.equal(p.rank,'Apprentice');
});
test('every $10 logged adds a florin, up to 50 in a week, and undoing takes it back',()=>{
 const s=plan(),base=Florence.purse(s,day).florins;
 Progress.log(s,'a',95.5,day,'b');
 let p=Florence.purse(s,day);assert.equal(p.saved,9);assert.equal(p.florins,base+20+9);
 Progress.log(s,'a',4.5,day,'c');assert.equal(Florence.purse(s,day).saved,10);
 Progress.log(s,'a',5000,day,'d');assert.equal(Florence.purse(s,day).saved,50);
 Progress.log(s,'a',30,'2031-01-13','e');assert.equal(Florence.purse(s,'2031-01-13').saved,53);
 assert.equal(Florence.purse(s,day).saved,50,'future entries wait their turn');
 Progress.undo(s,'d');assert.equal(Florence.purse(s,day).saved,10);
 s.goals=[];assert.equal(Florence.purse(s,day).saved,0,'entries of deleted goals stop counting');
});
test('places unlock at their exact threshold and the message names what is new',()=>{
 const s=plan();s.goals=[];const weeks=n=>Array.from({length:n},(_,i)=>({start:new Date(Date.parse('2031-01-06')-i*6048e5).toISOString().slice(0,10),review:true,limit:null}));
 s.progress.weeks=weeks(5);const before=Florence.purse(s,day);assert.equal(before.florins,50);assert.equal(before.togo,10);
 s.progress.weeks=weeks(6);const after=Florence.purse(s,day);assert.equal(after.open,3);
 assert.deepEqual(Florence.gained(before,after),{florins:10,places:[Florence.PLACES[2]]});
 s.progress.weeks=weeks(90);const all=Florence.purse(s,day);
 assert.equal(all.next,null);assert.equal(all.togo,0);assert.equal(all.percent,100);assert.equal(all.rank,'Il Magnifico');
});
test('every local file the pages and styles refer to exists',()=>{
 const read=f=>fs.readFileSync(path.join(root,f),'utf8'),wanted=new Set();
 for(const f of fs.readdirSync(root).filter(f=>/\.(css|html|js|webmanifest)$/.test(f)))for(const m of read(f).matchAll(/(?:url\("|src="|href="|"src": ")(?:\.\/)?([\w-]+\.(?:css|js|svg|png|webp|woff2|webmanifest))"/g))wanted.add(m[1]);
 assert.ok(wanted.has('florence-night.webp')&&wanted.has('florin.svg'));
 for(const f of wanted)assert.ok(fs.existsSync(path.join(root,f)),f);
 assert.match(read('index.html'),/font-src 'self'/);
});
