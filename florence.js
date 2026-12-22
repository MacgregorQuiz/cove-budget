// Florence turns saving and weekly check-ins into a city that paints itself in. Florins are worked out
// from the plan each time, so there is nothing extra to store, sync or correct.
(() => {
 'use strict';
 const PER=10, WEEK_CAP=50, SEEN='cove-florence-seen', LIGHT='cove-florence-light';
 // Same order as FlorenceScene.SPOTS.
 const PLACES=[
  {key:'bottega',name:'Your bottega',need:0,year:'1252',line:'Where every master starts out',note:'Leonardo and Botticelli both learned their trade as apprentices in a Florentine workshop. The city had been striking its gold florin since 1252, and merchants across Europe trusted it.'},
  {key:'niccolo',name:'Porta San Niccolò',need:30,year:'1324',line:'The gate that kept its full height',note:'Most of the city’s gate towers were cut down in the 1500s. This one was spared, sheltered by the hill behind it, and you can still climb it in summer.'},
  {key:'pontevecchio',name:'Ponte Vecchio',need:60,year:'1345',line:'A bridge lined with goldsmiths',note:'Butchers traded here until 1593, when Ferdinando I decided the smell was beneath him and gave the shops to goldsmiths. Jewellers have been here ever since.'},
  {key:'signoria',name:'Palazzo Vecchio',need:120,year:'1299',line:'The city’s town hall, then and now',note:'Florence was governed from this fortress, and the mayor still works here. Michelangelo’s David stood by its door from 1504 until 1873. A copy keeps its place today.'},
  {key:'santacroce',name:'Santa Croce',need:200,year:'1294',line:'Resting place of giants',note:'Michelangelo, Galileo and Machiavelli are all buried here. The small dome beside the church is the Pazzi Chapel, designed by Brunelleschi.'},
  {key:'uffizi',name:'The Uffizi',need:280,year:'1560',line:'Offices that became a gallery',note:'“Uffizi” simply means offices. Vasari designed them for the city’s magistrates, and the Medici filled the top floor with art. Botticelli’s Birth of Venus hangs here.'},
  {key:'campanile',name:'Giotto’s Campanile',need:360,year:'1334',line:'414 steps to the best view in town',note:'Giotto was nearly seventy when he took on this bell tower, and he lived to see only the lowest level built. Two other architects finished it by 1359.'},
  {key:'baptistery',name:'The Baptistery',need:440,year:'1059',line:'Home of the Gates of Paradise',note:'Ghiberti spent 27 years on one pair of gilded doors. Michelangelo is said to have called them fit to be the gates of Paradise, and the name stuck.'},
  {key:'duomo',name:'The Duomo',need:560,year:'1436',line:'Brunelleschi’s impossible dome',note:'For more than a century the cathedral had a hole where its dome should be. Brunelleschi closed it with over four million bricks and no scaffolding from the ground. It is still the largest brick dome ever built.'},
  {key:'pitti',name:'Palazzo Pitti',need:700,year:'1458',line:'A banker’s palace and its gardens',note:'The banker Luca Pitti began it to outshine the Medici. About a century later the Medici bought it and laid out the Boboli Gardens on the hill behind.'},
  {key:'miniato',name:'San Miniato al Monte',need:850,year:'1018',line:'The whole city at your feet',note:'This marble church has watched over Florence for a thousand years. From its steps you can see every place you have unlocked.'}
 ];
 const RANKS=[[0,'Apprentice'],[120,'Journeyman'],[280,'Artisan'],[440,'Master'],[700,'Patron'],[850,'Il Magnifico']];
 const LIGHTS=[['gold','Golden hour','sun',0],['morning','Morning','dawn',60],['night','Starlight','moon',280]];
 // XP plus one florin for every $10 logged towards a goal or paid off a debt, up to 50 in any week so the pace stays steady.
 function purse(s,date){
  const z=Progress.score(s,date),ids=new Set(s.goals.map(g=>g.id)),weeks=new Map();
  for(const e of s.progress?.entries||[])if(e.date<=date&&ids.has(e.goal)){const w=Progress.monday(e.date);weeks.set(w,(weeks.get(w)||0)+Math.round(e.amount*100))}
  // Paying a debt below its lowest recorded balance counts too. Borrowing it back and repaying it doesn't.
  let repaid=0;
  for(const a of s.wealth?.accounts||[])if(['card','credit','loan','mortgage'].includes(a.kind)){
   let low=null;for(const b of a.balances)if(b.date<=date){if(low!==null&&b.amount<low){const w=Progress.monday(b.date),c=Math.round((low-b.amount)*100);weeks.set(w,(weeks.get(w)||0)+c);repaid+=c}low=low===null?b.amount:Math.min(low,b.amount)}
  }
  const saved=[...weeks.values()].reduce((n,c)=>n+Math.min(WEEK_CAP,Math.floor(c/100/PER)),0),florins=z.xp+saved;
  const open=PLACES.filter(p=>florins>=p.need).length,next=PLACES[open]||null,from=PLACES[open-1].need;
  return {...z,saved,repaid:repaid/100,florins,open,next,togo:next?next.need-florins:0,percent:next?Math.floor((florins-from)/(next.need-from)*100):100,rank:RANKS.filter(r=>florins>=r[0]).at(-1)[1]};
 }
 const now=()=>purse(state,today);
 const plural=n=>n.toLocaleString('en-CA')+(n===1?' florin':' florins');
 const coin='<img class="florin" src="florin.svg" alt="">';
 const read=k=>{try{return globalThis.localStorage?.getItem(k)||''}catch{return ''}},write=(k,v)=>{try{globalThis.localStorage?.setItem(k,v)}catch{}};
 const calm=()=>!!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
 let scene=null,canvas=null,stage=null,pins=[],picked='',frame=0,last=0,awake=0,slow=0,scale=1,tour=0,light=read(LIGHT)||'gold',watcher=null,onScreen=true,sizer=null,failed=false,held=false,listening=false;

 // ---- pieces used on other pages
 // The same view of the city twice: drawing underneath, painting above it, revealed from the left as places open.
 function postcard(p,cls=''){
  const share=PLACES.length===p.open?100:Math.round((p.open-1+p.percent/100)/(PLACES.length-1)*100);
  return `<span class="postcard ${cls}" style="--done:${share}%"><img src="florence-sketch.webp" alt=""><img class="painted" src="florence.webp" alt=""></span>`;
 }
 const chip=()=>{const p=now();return btn('nav',coin+`<span>${p.florins.toLocaleString('en-CA')}<span class="sr"> florins</span></span>`,'','plain rankLink','Progress')};
 function meter(p){
  return `<div class="xpScale" role="progressbar" aria-label="${p.next?'Progress to '+esc(p.next.name):'Every place unlocked'}" aria-valuemin="0" aria-valuenow="${p.percent}" aria-valuemax="100"><i style="width:${p.percent}%"></i></div>`;
 }
 function teaser(p){
  return btn('nav',`${postcard(p)}<span class="teaserText"><span class="rankFace">${coin}<span><strong>${plural(p.florins)}</strong><small>${p.rank} · ${p.open} of ${PLACES.length} places</small></span></span>
   ${meter(p)}<span class="row rankStat"><small>${p.next?`${p.togo} more to unlock ${esc(p.next.name)}`:'All of Florence is yours'}</small><span>${ic('flame',15)}${p.streak?p.streak+'-week streak':'Start a streak'}</span></span></span>`,'','plain rankOpen florenceCard','Progress');
 }

 // ---- the page
 function card(){
  const p=now(),i=PLACES.findIndex(x=>x.key===picked);
  if(i<0)return `<div class="floSum"><div class="rankFace">${coin}<span><strong>${plural(p.florins)}</strong><small>${p.rank} · ${p.open} of ${PLACES.length} places painted</small></span></div>${meter(p)}
   <div class="row"><small>${p.next?`<b>${p.togo}</b> more to unlock ${esc(p.next.name)}`:'Every place is painted. The city is yours.'}</small>${p.next?btn('florenceGo','See it'+ic('arrow',14),'','link',p.next.key):''}</div></div>`;
  const x=PLACES[i],open=p.florins>=x.need;
  return `<div class="floPlace"><div class="row"><small class="floYear">${open?x.year:ic('lock',13)+' '+plural(x.need)}</small>${iconBtn('florenceClose','close','Back to the whole city')}</div>
   <h2>${esc(x.name)}</h2><p class="floLine">${esc(x.line)}</p>${open?`<p>${esc(x.note)}</p>`:`<p><strong>${plural(x.need-p.florins)} to go.</strong> Keep up your weekly check-ins, and log your savings and debt payments. The colour arrives when you get there.</p>${btn('progressLog','Log savings','plus','primary')}`}</div>`;
 }
 const lights=p=>LIGHTS.map(([k,name,icon,need])=>{const ok=p.florins>=need;return `<button type="button" class="floLight" data-act="florenceLight" data-val="${k}" aria-pressed="${light===k}" ${ok?'':'disabled'} title="${ok?name:name+' · unlocks at '+need+' florins'}">${ic(icon,17)}<span class="sr">${name}${ok?'':', unlocks at '+need+' florins'}</span></button>`}).join('');
 function view(){
  const p=now();if(!LIGHTS.some(l=>l[0]===light&&p.florins>=l[3]))light='gold';
  return `<section class="floStage" data-florence aria-label="Your Florence">
    <div class="floCanvas">${postcard(p,'floStill')}</div><div class="floPins"></div>
    <div class="floTop"><div class="floLights" role="group" aria-label="Time of day">${lights(p)}</div>
     <div class="floTools">${p.open>1?btn('florenceTour','Tour','play','floTour'):''}${iconBtn('florenceZoom','plus','Zoom in','.8')}${iconBtn('florenceZoom','minus','Zoom out','1.25')}</div></div>
    <div class="floCard" aria-live="polite">${card()}</div></section>
   <div class="floRail" role="list" aria-label="Places in Florence">${PLACES.map(x=>{const open=p.florins>=x.need,next=p.next===x;return `<span role="listitem"><button type="button" class="floStop${open?' open':''}${next?' next':''}" data-act="florenceGo" data-val="${x.key}" aria-pressed="${picked===x.key}"><i>${open?ic('tick',14):ic('lock',13)}</i><span><strong>${esc(x.name)}</strong><small>${open?x.year:next?p.togo+' to go':plural(x.need)}</small></span></button></span>`}).join('')}</div>`;
 }
 const refreshCard=()=>{const c=stage?.querySelector('.floCard');if(c){c.innerHTML=card();c.classList.remove('swap');void c.offsetWidth;c.classList.add('swap')}
  document.querySelectorAll('.floStop').forEach(b=>b.setAttribute('aria-pressed',b.dataset.val===picked));pins.forEach(b=>b.classList.toggle('picked',b.dataset.val===picked))};

 // ---- drawing loop. Sleeps when nothing has been touched for a while, so it doesn't drain a phone.
 const wake=(s=24)=>{awake=Math.max(awake,performance.now()+s*1000);if(!frame&&scene&&onScreen&&stage?.isConnected){last=performance.now();frame=requestAnimationFrame(tick)}};
 function resize(){
  if(!scene||!stage?.isConnected)return;const r=canvas.parentNode.getBoundingClientRect(),d=Math.min(globalThis.devicePixelRatio||1,1.75)*scale;
  if(r.width&&scene.size(Math.round(r.width*d),Math.round(r.height*d)))paintNow();
 }
 function paintNow(){scene.draw();place()}
 function place(){
  const box=canvas.parentNode,w=box.clientWidth,h=box.clientHeight,taken=[];
  const spots=pins.map((el,i)=>({el,i,p:scene.project(i)})).sort((a,b)=>(a.p?.z||1e9)-(b.p?.z||1e9));
  for(const {el,i,p} of spots){
   let x=p?p.x*w:-99,y=p?p.y*h-10:-99;const hide=!p||x<12||x>w-12||y<18||y>h-6;
   if(!hide)for(const t of taken)if(Math.abs(t[0]-x)<30&&Math.abs(t[1]-y)<30)y=t[1]-31;
   if(!hide)taken.push([x,y]);el.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;el.style.zIndex=20-(taken.length>19?19:taken.length);el.classList.toggle('off',hide);el.classList.toggle('under',y<104);
  }
 }
 function tick(t){
  frame=0;if(!stage?.isConnected||!onScreen||document.hidden)return;
  const dt=Math.min(.05,(t-last)/1000),gap=t-last,busy=scene.busy();
  // Water and sky only need half the frames a moving camera does.
  if(!busy&&!drag.size&&gap<30){frame=requestAnimationFrame(tick);return}
  last=t;if(!busy&&!drag.size&&!picked&&!tour)scene.drift(dt*.022);
  scene.step(busy?Math.min(.3,(gap)/1000):dt);if(gap>(busy?34:52))slow++;else slow=Math.max(0,slow-1);
  if(slow>14&&scale>.55){scale*=.8;slow=0;resize()}
  paintNow();if(t<awake||busy)frame=requestAnimationFrame(tick);
 }
 function still(){if(calm()){scene.step(60);paintNow()}else wake()}
 const drag=new Map();let pinch=0,moved=0;
 function listen(el){
  el.addEventListener('pointerdown',e=>{endTour();drag.set(e.pointerId,[e.clientX,e.clientY]);moved=0;pinch=0;try{el.setPointerCapture(e.pointerId)}catch{}wake()});
  el.addEventListener('pointermove',e=>{const a=drag.get(e.pointerId);if(!a)return;const dx=e.clientX-a[0],dy=e.clientY-a[1];drag.set(e.pointerId,[e.clientX,e.clientY]);moved+=Math.abs(dx)+Math.abs(dy);
   if(drag.size===2){const [p,q]=[...drag.values()],l=Math.hypot(p[0]-q[0],p[1]-q[1]);if(pinch)scene.zoom(pinch/l);pinch=l;scene.pan(dx*.5,dy*.5)}
   else if(e.shiftKey||e.buttons===2)scene.pan(dx,dy);else scene.orbit(dx*.006,dy*.005);calm()?paintNow():wake()});
  const up=e=>{const tap=drag.delete(e.pointerId)&&moved<6&&e.type==='pointerup';pinch=0;if(!tap)return;
   const r=el.getBoundingClientRect();let best='',d=64;PLACES.forEach((p,i)=>{const s=scene.project(i);if(!s)return;const n=Math.hypot(s.x*r.width-(e.clientX-r.left),(s.y*r.height-(e.clientY-r.top))*.7);if(n<d){d=n;best=p.key}});if(best)go(best)};
  el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up);el.addEventListener('contextmenu',e=>e.preventDefault());
  el.addEventListener('wheel',e=>{if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();endTour();scene.zoom(Math.exp(e.deltaY*.006));calm()?paintNow():wake()},{passive:false});
  el.addEventListener('keydown',e=>{const k={ArrowLeft:[-.12,0],ArrowRight:[.12,0],ArrowUp:[0,.07],ArrowDown:[0,-.07]}[e.key];if(k)scene.orbit(...k);else if(e.key==='+'||e.key==='=')scene.zoom(.88);else if(e.key==='-')scene.zoom(1.14);else return;e.preventDefault();endTour();calm()?paintNow():wake()});
 }
 function go(key,keep){if(!keep)endTour();picked=key;refreshCard();if(!scene)return;scene.goTo(key||null,calm()?0:2.3);still()}
 const endTour=()=>{if(tour){clearTimeout(tour);tour=0;stage?.classList.remove('touring')}};
 function startTour(){
  if(tour){endTour();return go('')}
  const list=PLACES.filter(p=>now().florins>=p.need).map(p=>p.key);let i=0;stage.classList.add('touring');
  const step=()=>{if(!stage?.isConnected){tour=0;return}if(i>=list.length){endTour();return go('')}go(list[i++],true);wake(12);tour=setTimeout(step,7600)};step();
 }
 // Newly earned places arrive as bare drawing, then the colour sweeps over them.
 function arrivals(p){
  const open=PLACES.slice(0,p.open).map(x=>x.key),old=read(SEEN);
  PLACES.forEach((x,i)=>scene.setPaint(i,i<p.open?1:0));
  let seen=null;try{seen=old?JSON.parse(old):null}catch{}
  const fresh=Array.isArray(seen)?open.filter(k=>!seen.includes(k)):open;
  // A message is about to cover the page: leave new places unpainted until it closes.
  if(held&&fresh.length){fresh.forEach(k=>scene.setPaint(PLACES.findIndex(x=>x.key===k),0));return ''}
  if(!demo)write(SEEN,JSON.stringify(open));
  if(!fresh.length||calm())return fresh.length&&Array.isArray(seen)?fresh.at(-1):'';
  fresh.forEach((k,n)=>scene.reveal(PLACES.findIndex(x=>x.key===k),Array.isArray(seen)?1.9+n*.5:.5+n*.45));
  return Array.isArray(seen)?fresh.at(-1):'';
 }
 function mount(){
  const el=document.querySelector?.('[data-florence]');
  if(!el||!el.querySelector||typeof requestAnimationFrame!=='function'){if(stage){endTour();picked='';stage=null}return}
  if(!listening&&dialog.addEventListener){listening=true;dialog.addEventListener('close',()=>{if(held&&!dialog.open){held=false;mount()}})}
  const returning=stage;stage=el;const box=el.querySelector('.floCanvas'),holder=el.querySelector('.floPins'),p=now();if(!box)return;
  if(!scene&&!failed)try{
   canvas=document.createElement('canvas');canvas.tabIndex=0;canvas.setAttribute('role','img');canvas.setAttribute('aria-label','A model of Renaissance Florence. Drag or use the arrow keys to turn it. Places are listed below.');
   scene=globalThis.FlorenceScene?.create(canvas)||null;if(!scene)failed=true;else{listen(canvas);scene.mood(light,true);scene.goTo(null,0);if(!calm()){scene.cam.y-=.55;scene.cam.d*=1.12;scene.goTo(null,3.2)}}
  }catch(e){console.warn('Florence is showing as a picture:',e.message);scene=null;failed=true}
  if(failed){el.classList.add('flat');return}
  box.append(canvas);el.classList.add('live');
  holder.innerHTML=PLACES.map((x,i)=>{const open=i<p.open,next=i===p.open;return `<button type="button" class="floPin${open?' open':''}${next?' next':''}" data-act="florenceGo" data-val="${x.key}" tabindex="-1"><i>${open?'':ic('lock',11)}</i><span>${esc(x.name)}${next?`<small>${p.togo} to go</small>`:''}</span></button>`}).join('');
  pins=[...holder.children];
  const found=arrivals(p);if(!returning)picked='';
  if(found){picked=found;scene.goTo(found,calm()?0:2.6);globalThis.setTimeout(()=>stage?.isConnected&&celebrate(),calm()?0:2400)}
  refreshCard();
  sizer?.disconnect();watcher?.disconnect();
  if(globalThis.ResizeObserver){sizer=new ResizeObserver(resize);sizer.observe(box)}
  if(globalThis.IntersectionObserver){watcher=new IntersectionObserver(e=>{onScreen=e.at(-1).isIntersecting;if(onScreen)calm()?paintNow():wake()});watcher.observe(box)}
  const rail=document.querySelector('.floRail'),here=rail?.querySelector('[aria-pressed=true],.next');if(here)rail.scrollLeft=here.offsetLeft-rail.offsetLeft-70;
  resize();calm()?still():(paintNow(),wake());
 }
 function celebrate(){
  if(calm())return;const g=document.createElement('div');g.className='floLeaf';g.setAttribute('aria-hidden','true');
  g.innerHTML=Array.from({length:26},(_,i)=>`<i style="left:${(i*37)%100}%;--d:${(i%9)*.13}s;--x:${((i*53)%60)-30}px;--r:${(i*71)%360}deg;--s:${.6+(i%5)*.18}"></i>`).join('');stage.append(g);setTimeout(()=>g.remove(),4600);
 }
 document.addEventListener?.('visibilitychange',()=>{if(!document.hidden&&stage?.isConnected&&!calm())wake()});
 function act(a,v){
  if(a==='florenceGo'){const r=stage?.getBoundingClientRect();if(r&&!stage.contains(document.activeElement)&&(r.top<50||r.top>innerHeight*.45))stage.scrollIntoView({behavior:calm()?'auto':'smooth',block:'center'});return go(v)}
  if(a==='florenceClose')return go('');
  if(a==='florenceTour')return startTour();
  if(a==='florenceZoom'&&scene){endTour();scene.zoom(+v);return calm()?paintNow():wake()}
  if(a==='florenceLight'&&LIGHTS.some(l=>l[0]===v&&now().florins>=l[3])){light=v;write(LIGHT,v);document.querySelectorAll('.floLight').forEach(b=>b.setAttribute('aria-pressed',b.dataset.val===v));if(scene){scene.mood(v,calm());still()}}
 }
 // What changed between two moments, for the message shown after earning something.
 const gained=(before,after)=>({florins:after.florins-before.florins,places:PLACES.slice(before.open,after.open)});
 globalThis.Florence={PLACES,purse,gained,view,mount,act,chip,teaser,postcard,plural,coin,now,hold:()=>{held=true}};
})();
