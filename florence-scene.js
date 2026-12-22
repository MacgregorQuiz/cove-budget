// A small WebGL2 model of Renaissance Florence. Everything is generated here: no libraries, models or images.
(() => {
 'use strict';
 const TAU=Math.PI*2, WATER=-.42;
 const riverZ=x=>20+1.5*Math.sin(x*.045+.6)+(Math.abs(x)>40?Math.sin((Math.abs(x)-40)*.04)*7*Math.sign(x):0), HALF=2.7;
 // x east, z south. view = [target height, distance, yaw, pitch]
 const SPOTS=[
  {key:'bottega',at:[-2,26.4],top:2.1,view:[.8,9.5,.12,.3],reach:8},
  {key:'niccolo',at:[21.5,25.4],top:4.9,view:[2.2,15,-.42,.34],reach:9},
  {key:'pontevecchio',at:[-8,20],top:2.2,view:[.8,17,1.0,.34],reach:9},
  {key:'signoria',at:[3,6.5],top:8.8,view:[4.1,24,-.55,.33],reach:12},
  {key:'santacroce',at:[18,7],top:5.4,view:[1.8,20,-.75,.42],reach:11},
  {key:'uffizi',at:[3.2,13.4],top:2.9,view:[1.2,18,.35,.5],reach:7},
  {key:'campanile',at:[-5.6,-5.6],top:9,view:[4.6,24,-.42,.3],reach:6},
  {key:'baptistery',at:[-11,-9],top:4.3,view:[1.5,17,-.7,.4],reach:12},
  {key:'duomo',at:[3,-9],top:12.6,view:[6,34,.42,.3],reach:18},
  {key:'pitti',at:[-18,30.5],top:3.4,view:[1.4,21,.42,.46],reach:13},
  {key:'miniato',at:[28.5,42],top:9,view:[6,19,.42,.2],reach:14}
 ];
 const HOME={at:[1.5,7],view:[6.6,55,.3,.185]};
 const MOODS={
  gold:{sun:[-.72,.42,.5],sunC:[3.5,2.25,1.2],sky:[.60,.62,.78],gnd:[.50,.36,.26],haze:[.95,.72,.50],top:[.13,.33,.72],low:[1.10,.76,.45],night:0},
  morning:{sun:[.62,.62,.46],sunC:[3.0,2.7,2.25],sky:[.62,.74,.95],gnd:[.46,.40,.34],haze:[.80,.84,.88],top:[.22,.42,.72],low:[.93,.92,.88],night:0},
  night:{sun:[-.4,.7,.42],sunC:[.42,.56,1.0],sky:[.10,.14,.33],gnd:[.12,.10,.16],haze:[.055,.085,.23],top:[.012,.03,.13],low:[.10,.15,.38],night:1}
 };
 // ---- noise shared by terrain and planting
 let seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return (seed&0xfffffff)/0x10000000};
 const hash=(x,y)=>{const s=Math.sin(x*127.1+y*311.7)*43758.5453;return s-Math.floor(s)};
 const smooth=(a,b,x)=>{x=Math.min(1,Math.max(0,(x-a)/(b-a)));return x*x*(3-2*x)};
 const noise=(x,y)=>{const i=Math.floor(x),j=Math.floor(y),u=smooth(0,1,x-i),v=smooth(0,1,y-j);
  return (hash(i,j)*(1-u)+hash(i+1,j)*u)*(1-v)+(hash(i,j+1)*(1-u)+hash(i+1,j+1)*u)*v};
 const bump=(x,z,cx,cz,r,h)=>h*Math.exp(-((x-cx)**2+(z-cz)**2)/(r*r));
 function ground(x,z){
  const d=Math.hypot(x/1.08,z-10),away=Math.abs(z-riverZ(x));
  const hills=smooth(40,104,d)*(1.2+6.5*noise(x*.034+9,z*.034+4)+2*noise(x*.09,z*.09));
  return (hills+bump(x,z,34,-84,30,8)+bump(x,z,-56,-78,30,5))*smooth(4,26,away)
   +(bump(x,z,29.5,44,10,5.2)+bump(x,z,-19,41,8,2.8)+bump(x,z,4,52,18,5))*smooth(4,11,z-riverZ(x));
 }
 // ---- mesh builder: 32 byte vertices
 function Mesh(){
  let cap=1<<16,n=0,buf=new ArrayBuffer(cap*32),f=new Float32Array(buf),b=new Uint8Array(buf),s=new Int8Array(buf);
  const idx=[];let ox=0,oy=0,oz=0,ca=1,sa=0,place=0;
  const put=(p,nr,c,u,v,m,sd)=>{
   if(n===cap){cap*=2;const nb=new ArrayBuffer(cap*32);new Uint8Array(nb).set(b);buf=nb;f=new Float32Array(buf);b=new Uint8Array(buf);s=new Int8Array(buf)}
   const i=n*8,j=n*32;
   f[i]=ox+p[0]*ca+p[2]*sa;f[i+1]=oy+p[1];f[i+2]=oz-p[0]*sa+p[2]*ca;
   s[j+12]=(nr[0]*ca+nr[2]*sa)*127;s[j+13]=nr[1]*127;s[j+14]=(-nr[0]*sa+nr[2]*ca)*127;
   b[j+16]=c[0];b[j+17]=c[1];b[j+18]=c[2];b[j+19]=sd*255;
   f[i+5]=u;f[i+6]=v;b[j+28]=m;b[j+29]=place;return n++};
  const cross=(a,p,q)=>{const x=p[0]-a[0],y=p[1]-a[1],z=p[2]-a[2],X=q[0]-a[0],Y=q[1]-a[1],Z=q[2]-a[2];
   const r=[y*Z-z*Y,z*X-x*Z,x*Y-y*X],l=Math.hypot(...r)||1;return r.map(v=>v/l)};
  const M={
   at(x,z,rot=0,y=0){ox=x;oy=y;oz=z;ca=Math.cos(rot);sa=Math.sin(rot);return M},
   place(i){place=i;return M},
   // pts wind a-b-c-d with a bottom left; `from` is a point inside the solid so faces always look outward
   quad(pts,from,c,m=0,u=1,v=1,sd=rnd(),ns){
    let nr=cross(pts[0],pts[1],pts[pts.length-1]);
    if(from){const q=[0,1,2].map(k=>pts.reduce((t,p)=>t+p[k],0)/pts.length-from[k]);if(q[0]*nr[0]+q[1]*nr[1]+q[2]*nr[2]<0)nr=nr.map(x=>-x)}
    const uv=pts.length===4?[[0,0],[u,0],[u,v],[0,v]]:[[0,0],[u,0],[u/2,v]];
    const k=pts.map((p,i)=>put(p,ns?ns[i]:nr,c,uv[i][0],uv[i][1],m,sd));
    idx.push(k[0],k[1],k[2]);if(k.length===4)idx.push(k[0],k[2],k[3]);
   },
   grid(w,h,fn,c,m){const first=n;for(let j=0;j<=h;j++)for(let i=0;i<=w;i++){const [p,nr]=fn(i/w,j/h);put(p,nr,c,p[0],p[2],m,.5)}
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){const a=first+j*(w+1)+i;idx.push(a,a+1,a+w+2,a,a+w+2,a+w+1)}},
   // walls are measured in whole cells so no window is ever cut off at a corner
   box(x,y,z,w,h,d,c,m=0,cell=[.42,.5],top=true,sd=rnd()){
    const X=w/2,Z=d/2,o=[x,y+h/2,z],cu=m?Math.max(1,Math.round(w/cell[0])):w,cd=m?Math.max(1,Math.round(d/cell[0])):d,cv=m?Math.max(1,Math.round(h/cell[1])):h;
    const p=(i,j,k)=>[x+i*X,y+j*h,z+k*Z];
    M.quad([p(-1,0,1),p(1,0,1),p(1,1,1),p(-1,1,1)],o,c,m,cu,cv,sd);M.quad([p(1,0,-1),p(-1,0,-1),p(-1,1,-1),p(1,1,-1)],o,c,m,cu,cv,sd);
    M.quad([p(1,0,1),p(1,0,-1),p(1,1,-1),p(1,1,1)],o,c,m,cd,cv,sd);M.quad([p(-1,0,-1),p(-1,0,1),p(-1,1,1),p(-1,1,-1)],o,c,m,cd,cv,sd);
    if(top)M.quad([p(-1,1,1),p(1,1,1),p(1,1,-1),p(-1,1,-1)],o,c,0,w,d,sd);
   },
   gable(x,y,z,w,h,d,c,along='x',wall,over=.09,m=1){
    const o=[x,y-.3,z],sl=Math.hypot(h,(along==='x'?d:w)/2);
    const p=along==='x'?(a,b,e)=>[x+a,b,z+e]:(a,b,e)=>[x+e,b,z+a];const L=(along==='x'?w:d)/2+over,D=(along==='x'?d:w)/2,lip=over*h/D,t=.05;
    for(const s of [1,-1]){
     M.quad([p(-L,y-lip+t,s*(D+over)),p(L,y-lip+t,s*(D+over)),p(L,y+h+t,0),p(-L,y+h+t,0)],o,c,m,L*2,sl);
     M.quad([p(-L,y-lip-.02,s*(D+over)),p(L,y-lip-.02,s*(D+over)),p(L,y-lip+t,s*(D+over)),p(-L,y-lip+t,s*(D+over))],o,c.map(v=>v*.7),0);
     if(wall)M.quad([p(s*(L-over),y,-D),p(s*(L-over),y,D),p(s*(L-over),y+h,0)],[x,y,z],wall,0,D*2,h);
     M.quad([p(s*L,y-lip+t,-D-over),p(s*L,y-lip+t,D+over),p(s*L,y+h+t,0)],[x,y,z],c.map(v=>v*.62),0);
    }
   },
   hip(x,y,z,w,h,d,c,over=.12,m=1){
    const X=w/2+over,Z=d/2+over,r=Math.max(0,X-Z),q=Math.max(0,Z-X),o=[x,y-.4,z],s=Math.hypot(h,Math.min(X,Z));
    const A=[x-X,y,z+Z],B=[x+X,y,z+Z],C=[x+X,y,z-Z],D=[x-X,y,z-Z],e=X>Z?[[x-r,y+h,z],[x+r,y+h,z]]:[[x,y+h,z+q],[x,y+h,z-q]];
    if(X>Z){M.quad([A,B,e[1],e[0]],o,c,m,X*2,s);M.quad([C,D,e[0],e[1]],o,c,m,X*2,s);M.quad([B,C,e[1]],o,c,m,Z*2,s);M.quad([D,A,e[0]],o,c,m,Z*2,s)}
    else{M.quad([B,C,e[1],e[0]],o,c,m,Z*2,s);M.quad([D,A,e[0],e[1]],o,c,m,Z*2,s);M.quad([A,B,e[0]],o,c,m,X*2,s);M.quad([C,D,e[1]],o,c,m,X*2,s)}
   },
   prism(x,y,z,r,h,k,c,m=0,{r2=r,rot=TAU/k/2,cell=[.42,.5],cap=true,from=0,to=k,round=false}={}){
    const o=[x,y+h*.4,z],q=(i,R,Y)=>[x+Math.cos(rot+i*TAU/k)*R,Y,z+Math.sin(rot+i*TAU/k)*R],side=2*r*Math.sin(Math.PI/k);
    const u=m?Math.max(1,Math.round(side/cell[0])):side,v=m?Math.max(1,Math.round(h/cell[1])):h,nn=i=>{const a=rot+i*TAU/k,t=Math.atan2(r-r2,h);return [Math.cos(a)*Math.cos(t),Math.sin(t),Math.sin(a)*Math.cos(t)]};
    for(let i=from;i<to;i++){
     const pts=[q(i,r,y),q(i+1,r,y),q(i+1,r2,y+h),q(i,r2,y+h)];
     if(r2<.001)M.quad(pts.slice(0,3),o,c,m,u,v,.5,round?[nn(i),nn(i+1),nn(i+.5)]:null);else M.quad(pts,o,c,m,u,v,.5,round?[nn(i),nn(i+1),nn(i+1),nn(i)]:null);
     if(cap&&r2>.001)M.quad([q(i,r2,y+h),q(i+1,r2,y+h),[x,y+h,z]],o,c,0,1,1,.5);
    }
   },
   // pointed cupola: each rib follows Brunelleschi's "pointed fifth" arc
   dome(x,y,z,r,k,c,m,{point=.6,rib=null,ribW=.12,stop=.94,from=0,to=k,rows=12,rot=TAU/k/2,squash=1}={}){
    const R=r*(1+point),off=r*point,end=Math.acos(off/R)*stop,prof=t=>{const a=t*end;return [Math.cos(a)*R-off,Math.sin(a)*R*squash,a]};
    const o=[x,y,z],q=(i,p)=>[x+Math.cos(rot+i*TAU/k)*p[0],y+p[1],z+Math.sin(rot+i*TAU/k)*p[0]],side=2*r*Math.sin(Math.PI/k);
    for(let i=from;i<to;i++)for(let j=0;j<rows;j++){
     const a=prof(j/rows),b=prof((j+1)/rows),mid=rot+(i+.5)*TAU/k,nn=p=>[Math.cos(mid)*Math.cos(p[2]),Math.sin(p[2]),Math.sin(mid)*Math.cos(p[2])];
     const f=n;M.quad([q(i,a),q(i+1,a),q(i+1,b),q(i,b)],o,c,m,side*a[0]/r,R*end/rows,.5,[nn(a),nn(a),nn(b),nn(b)]);
     if(m)for(let e=f;e<f+4;e++)setV(e,(j/rows)*R*end);
    }
    if(rib)for(let i=from;i<=to;i++){if(to-from===k&&i===to)break;
     const a=rot+i*TAU/k,dx=Math.cos(a),dz=Math.sin(a);
     for(let j=0;j<rows;j++){const p=prof(j/rows),s=prof((j+1)/rows),g=ribW,at=(P,out,w)=>[x+dx*(P[0]+out*Math.cos(P[2]))-dz*w,y+P[1]+out*Math.sin(P[2]),z+dz*(P[0]+out*Math.cos(P[2]))+dx*w];
      const w0=g*(1-.45*j/rows),w1=g*(1-.45*(j+1)/rows);
      M.quad([at(p,g,-w0),at(p,g,w0),at(s,g,w1),at(s,g,-w1)],o,rib,0);
      M.quad([at(p,-.05,w0),at(p,g,w0),at(s,g,w1),at(s,-.05,w1)],[x+dx*p[0],y+p[1],z+dz*p[0]],rib,0);
      M.quad([at(p,-.05,-w0),at(p,g,-w0),at(s,g,-w1),at(s,-.05,-w1)],[x+dx*p[0],y+p[1],z+dz*p[0]],rib,0)}}
    return y+prof(1)[1];
   },
   ball(x,y,z,r,c,m=0,k=10){for(let j=0;j<k/2;j++)for(let i=0;i<k;i++){const p=(a,b)=>{const t=b/(k/2)*Math.PI-Math.PI/2,f=a/k*TAU;return [Math.cos(t)*Math.cos(f),Math.sin(t),Math.cos(t)*Math.sin(f)]};
     const v=[p(i,j),p(i+1,j),p(i+1,j+1),p(i,j+1)];M.quad(v.map(q=>[x+q[0]*r,y+q[1]*r,z+q[2]*r]),null,c,m,1,1,.5,v)}},
   // wall pierced by real arches. axis x; spans = [[start,end,spring,rise]]
   arcade(x0,x1,y0,y1,z,d,spans,c,m=12){
    const cut=x=>{for(const [a,b,s,r] of spans)if(x>a&&x<b){const t=(x-(a+b)/2)/((b-a)/2);return s+r*Math.sqrt(Math.max(0,1-t*t))}return y0};
    const xs=[x0,x1];for(const [a,b] of spans)for(let i=0;i<=14;i++){const t=(a+b)/2-Math.cos(i/14*Math.PI)*(b-a)/2;xs.push(t+(i===0?1e-4:i===14?-1e-4:0));if(i===0||i===14)xs.push(t)}
    xs.sort((a,b)=>a-b);
    for(let i=0;i+1<xs.length;i++){const a=xs[i],b=xs[i+1];if(b-a<1e-6)continue;const ca=cut(a),cb=cut(b),mid=[(a+b)/2,y1,z];
     for(const s of [1,-1]){const f=n;M.quad([[a,ca,z+s*d/2],[b,cb,z+s*d/2],[b,y1,z+s*d/2],[a,y1,z+s*d/2]],mid,c,m,b-a,y1);for(let e=0;e<4;e++)setUV(f+e,e===0||e===3?a:b,e===0?ca:e===1?cb:y1)}
     if(ca>y0||cb>y0)M.quad([[a,ca,z-d/2],[b,cb,z-d/2],[b,cb,z+d/2],[a,ca,z+d/2]],mid,c.map(v=>v*.72),0,1,1,.5);
    }
    M.quad([[x0,y1,z+d/2],[x1,y1,z+d/2],[x1,y1,z-d/2],[x0,y1,z-d/2]],[x0,y0,z],c,10,x1-x0,d);
    for(const [x,o] of [[x0,1],[x1,-1]])M.quad([[x,y0,z-d/2],[x,y0,z+d/2],[x,y1,z+d/2],[x,y1,z-d/2]],[x+o,y0,z],c,m,d,y1-y0);
   },
   done:()=>({data:new Uint8Array(buf,0,n*32),index:new Uint32Array(idx),count:idx.length,verts:n,floats:f})
  };
  const setV=(i,v)=>{f[i*8+6]+=v},setUV=(i,u,v)=>{f[i*8+5]=u;f[i*8+6]=v};
  return M;
 }
 // ---- the city
 const C={tile:[182,98,68],tile2:[196,118,84],tile3:[164,86,62],marble:[240,231,214],stone:[196,170,130],pietra:[158,146,128],dark:[74,60,50],gold:[236,184,72],
  cypress:[52,66,44],olive:[122,128,88],pine:[78,94,58],white:[246,240,228],brick:[186,112,78],verde:[70,82,76]};
 const WALLS=[[232,196,136],[240,214,166],[222,170,112],[236,186,140],[244,226,190],[214,158,116],[229,203,160],[238,200,150],[226,180,150]];
 const TILES=[C.tile,C.tile2,C.tile3,[188,108,76],[174,100,78],[158,92,72]];
 const pick=a=>a[Math.floor(rnd()*a.length)];
 function build(){
  seed=7;const m=Mesh();
  const keep=[[.6,-9,8.2,4.6],[-11,-9,3.4,3.2],[-5.6,-5.4,1.6,1.6],[2.2,5.6,5.2,3.7],[3.2,13.3,2.9,4.6],[14.8,7,8.2,3],[-1.2,30.2,3.6,5.8],[20.4,28.4,3,4.6],[-18,34.4,6.6,7.6],[-9,-19,4.6,2.2],[-25,2,5,2.1],[-9.6,29,2.7,1.8]];
  const nearest=(x,z)=>{let best=0,d=1e9;SPOTS.forEach((s,i)=>{const e=Math.hypot(x-s.at[0],z-s.at[1])/s.reach+(((z>riverZ(x))!==(s.at[1]>riverZ(x))&&i!==2)?3:0);if(e<d){d=e;best=i}});return best};
  const house=(x,z,w,d,rot,h,tone)=>{
   m.place(nearest(x,z)).at(x,z,rot,ground(x,z)-.05);const wall=tone||pick(WALLS).map(v=>v*(.93+rnd()*.1));
   m.box(0,0,0,w,h,d,wall,2,[.40,.46],false);
   rnd()<.18?m.hip(0,h,0,w,.3+rnd()*.14,d,pick(TILES),.08):m.gable(0,h,0,w,.26+d*.15,d,pick(TILES),'x',wall,.07);
   if(rnd()<.5){const cx=(rnd()-.5)*w*.6;m.box(cx,h+.12,d*.14,.12,.46,.12,wall.map(v=>v*.86));m.box(cx,h+.58,d*.14,.17,.05,.17,C.tile3)}
  };
  const merlons=(x,y,z,w,d,c,g=.24,h=.2)=>{for(let u=-w/2+g/2;u<=w/2;u+=g*1.7)for(const s of [1,-1])m.box(x+u,y,z+s*d/2,g*.8,h,.1,c);for(let u=-d/2+g;u<=d/2-g/2;u+=g*1.7)for(const s of [1,-1])m.box(x+s*w/2,y,z+u,.1,h,g*.8,c)};
  // terrain, denser near the walls
  m.place(255).at(0,0);const sp=t=>{const s=t*2-1;return Math.sign(s)*(Math.abs(s)*52+Math.pow(Math.abs(s),4)*150)};
  m.grid(150,150,(u,v)=>{const x=sp(u),z=9+sp(v),e=.6,y=ground(x,z),dx=ground(x+e,z)-ground(x-e,z),dz=ground(x,z+e)-ground(x,z-e),l=Math.hypot(dx,2*e,dz);return [[x,y,z],[-dx/l,2*e/l,-dz/l]]},[200,180,130],9);
  // embankments
  for(let x=-200;x<200;x+=2)for(const s of [1,-1]){const a=[x,riverZ(x)+s*HALF],b=[x+2,riverZ(x+2)+s*HALF],town=Math.abs(x)<38,t=town?.16:.02,o=[x,-1,a[1]+s*3],col=town?[206,182,146]:[150,140,100];
   m.quad([[a[0],-1.2,a[1]],[b[0],-1.2,b[1]],[b[0],t,b[1]],[a[0],t,a[1]]],o,col,12,2,1.4);
   if(town){m.quad([[a[0],t,a[1]],[b[0],t,b[1]],[b[0],t,b[1]+s*.16],[a[0],t,a[1]+s*.16]],[x,-2,a[1]],[228,208,174]);m.quad([[a[0],0,a[1]+s*.16],[b[0],0,b[1]+s*.16],[b[0],t,b[1]+s*.16],[a[0],t,a[1]+s*.16]],[x,0,a[1]],[214,190,152])}}
  // terraces on the old Roman grid
  for(let i=-9;i<=9;i++)for(let j=-7;j<=11;j++){
   const bx=i*4.5+(j%2)*.8,bz=j*3.75-.6,rot=.05*Math.sin(i*1.3+j)+(bx<-14?.16:0)+(bx>13?-.13:0);
   for(const row of [-1,1]){let u=-1.95;while(u<1.7){
     let w=.95+rnd()*.75;if(u+w>1.5)w=2.15-u;if(w<.6)break;w=Math.min(w,1.75);const cx=u+w/2,cz=row*.82,x=bx+cx*Math.cos(rot)+cz*Math.sin(rot)+Math.sin(bz*.2)*.7,z=bz-cx*Math.sin(rot)+cz*Math.cos(rot)+Math.sin(bx*.16)*.6;u+=w+.02;
     const e=Math.hypot(x/35,(z-10)/31.5),r=Math.abs(z-riverZ(x));
     if(e>.98||r<HALF+1.15||keep.some(k=>Math.abs(x-k[0])<k[2]+.6&&Math.abs(z-k[1])<k[3]+.6)||e>.82&&rnd()<(e-.8)*3.6)continue;
     if(Math.abs(x+8)<1.5&&r<HALF+2.4||Math.abs(x-9.2)<1.2&&r<HALF+2.2||Math.abs(x+17)<1.2&&r<HALF+2.2)continue;
     const h=.95+rnd()*.85+(e<.45?.25:0),tw=rnd()<.018;
     house(x,z,w,1.45,rot+(row<0?Math.PI:0),h);
     if(tw){const t=2.8+rnd()*1.2;m.box(0,0,0,.62,t,.62,[196,164,124],12);rnd()<.5?merlons(0,t,0,.62,.62,[204,172,130],.16,.16):m.hip(0,t,0,.62,.24,.62,C.tile3,.06)}
   }}
  }
  // riverside palaces, closer and more regular
  for(const s of [-1,1])for(let x=-30;x<30;x+=1.45){const z=riverZ(x)+s*(HALF+1.15);if([-8,9.2,-17].some(b=>Math.abs(x-b)<1.35)||s<0&&x>-.4&&x<6.6||s>0&&x>19.2&&x<24||s>0&&x>-4.6&&x<.8||rnd()<.05)continue;
   house(x,z,1.4,1.15,-Math.cos(x*.045+.6)*.0675+(s>0?Math.PI:0),1.3+rnd()*.75)}
  const L=i=>{const s=SPOTS[i];m.place(i).at(s.at[0],s.at[1],0,0);return s};
  const plaza=(x,z,w,d,c=[214,186,150])=>m.quad([[x-w/2,.035,z+d/2],[x+w/2,.035,z+d/2],[x+w/2,.035,z-d/2],[x-w/2,.035,z-d/2]],[x,-1,z],c,10,w,d);
  const rose=(x,y,z,r,ax)=>{for(const [q,c,t] of [[1.28,C.verde,.03],[1.1,C.gold,.05],[.86,[52,64,104],.07]])for(let i=0;i<20;i++){const p=a=>{const u=Math.cos(a)*r*q,v=Math.sin(a)*r*q;return ax==='x'?[x-t,y+v,z+u]:[x+u,y+v,z+t]};
    m.quad([p(i/20*TAU),p((i+1)/20*TAU),ax==='x'?[x-t,y,z]:[x,y,z+t]],ax==='x'?[x+1,y,z]:[x,y,z-1],c,c===C.gold?8:0,1,1,.5)}};
  const finial=(x,y,z,r)=>{m.ball(x,y,z,r,C.gold,8,12);m.box(x,y+r*.8,z,.045,r*1.9,.045,C.gold,8);m.box(x,y+r*1.7,z,r*1.0,.045,.045,C.gold,8)};

  // Santa Maria del Fiore
  L(8);plaza(-3.2,.2,21,9.4,[226,206,176]);
  const mc=[.62,.78];
  m.box(-5.2,0,0,8.2,3.0,5.0,C.marble,3,mc,false);
  for(const s of [1,-1]){m.quad([[-9.3,2.95,s*2.6],[-1.1,2.95,s*2.6],[-1.1,3.55,s*1.3],[-9.3,3.55,s*1.3]],[-5,0,0],C.tile,1,8.2,1.5);for(let i=0;i<5;i++)m.box(-9+i*1.9,0,s*2.55,.34,3.1,.3,C.white,3,[.34,.6])}
  m.box(-5.2,2.9,0,8.2,1.45,2.6,C.marble,3,[.62,.72],false);m.gable(-5.2,4.35,0,8.2,.75,2.6,C.tile,'x',C.marble,.1);
  for(let i=0;i<4;i++)for(const s of [1,-1])for(let k=0;k<12;k++){const p=a=>[-8.2+i*2+Math.cos(a)*.27,3.72+Math.sin(a)*.27,s*1.33];m.quad([p(k/12*TAU),p((k+1)/12*TAU),[-8.2+i*2,3.72,s*1.33]],[0,3,0],[54,58,84])}
  // west front
  m.box(-9.4,0,0,.42,3.2,5.3,C.white,3,[.66,.8]);m.box(-9.4,3.2,0,.42,1.5,2.9,C.white,3,[.58,.75],false);m.gable(-9.4,4.7,0,.42,.95,2.9,C.white,'x',C.white,.06,0);
  for(const z of [-2.62,-1.42,1.42,2.62]){m.box(-9.5,0,z,.4,z*z>4?3.7:5.1,.32,C.white,3,[.32,.6]);m.prism(-9.5,z*z>4?3.7:5.1,z,.2,.5,4,C.white,0,{r2:0})}
  rose(-9.62,3.9,0,.52,'x');rose(-9.62,2.55,-2.02,.24,'x');rose(-9.62,2.55,2.02,.24,'x');
  for(const [z,w,h] of [[0,.42,1.25],[-2.02,.3,.95],[2.02,.3,.95]]){m.box(-9.62,0,z,.1,h,w*2,[74,46,34]);m.gable(-9.64,h,z,.16,w*1.1,w*2.2,C.gold,'x',C.white,.03,8)}
  // crossing, tribunes and drum
  m.prism(0,0,0,3.35,4.7,8,C.marble,3,{cell:mc});
  for(const a of [0,Math.PI/2,-Math.PI/2]){const x=Math.cos(a)*3.0,z=Math.sin(a)*3.0;
   m.prism(x,0,z,2.15,2.7,8,C.marble,3,{cell:mc,cap:false});m.prism(x,2.7,z,2.28,.16,8,C.white);m.dome(x,2.86,z,1.85,8,C.tile,5,{point:.1,rib:C.white,ribW:.05,rows:7,stop:.97,squash:.8});
   for(let k=-2;k<=2;k++){const b=a+k*TAU/8+TAU/16;if(Math.abs(k+.5)>2)continue;m.box(x+Math.cos(b)*2.15,0,z+Math.sin(b)*2.15,.3,2.95,.3,C.white,3,[.3,.6])}}
  for(const a of [1,3,5,7]){const x=Math.cos(a*TAU/8)*3.3,z=Math.sin(a*TAU/8)*3.3;if(a===3||a===5)continue;m.prism(x,0,z,1.05,3.6,8,C.marble,3,{cell:[.8,.8],cap:false});m.dome(x,3.6,z,1.0,8,C.tile,5,{point:0,rows:5,stop:.98,squash:.7})}
  m.prism(0,4.7,0,3.45,.18,8,C.white);m.prism(0,4.88,0,3.16,1.5,8,C.marble,3,{cell:[2.4,1.5]});
  for(let i=0;i<8;i++){const a=i*TAU/8,R=3.16*Math.cos(Math.PI/8)+.03;for(const [q,c,o] of [[.56,C.verde,0],[.46,C.white,.02],[.34,[46,44,58],.04]])for(let k=0;k<18;k++){const p=t=>{const u=Math.cos(t)*q,v=Math.sin(t)*q;return [Math.cos(a)*(R+o)-Math.sin(a)*u,5.62+v,Math.sin(a)*(R+o)+Math.cos(a)*u]};
    m.quad([p(k/18*TAU),p((k+1)/18*TAU),[Math.cos(a)*(R+o),5.62,Math.sin(a)*(R+o)]],[0,5.6,0],c)}}
  m.prism(0,6.38,0,3.42,.2,8,C.white);
  const top=m.dome(0,6.58,0,3.14,8,[196,92,56],5,{point:.6,rib:C.white,ribW:.13,rows:18,stop:.9});
  m.prism(0,top-.12,0,.78,.2,8,C.white);m.prism(0,top+.08,0,.4,1.0,8,C.white,6,{cell:[.31,1]});
  for(let i=0;i<8;i++){const a=(i+.5)*TAU/8;m.box(Math.cos(a)*.52,top+.08,Math.sin(a)*.52,.12,.8,.12,C.white)}
  m.prism(0,top+1.08,0,.5,.1,8,C.white);m.prism(0,top+1.18,0,.4,.75,8,C.white,0,{r2:.05});finial(0,top+2.02,0,.17);

  // Giotto's Campanile
  L(6);let y=0;m.box(0,0,0,1.62,.3,1.62,C.white);
  [[1.5,2],[1.45,1.15],[1.25,1.05],[1.25,1.05],[1.75,.7]].forEach(([h,n],i)=>{m.box(0,y,0,1.36,h,1.36,C.marble,i<2?3:15,i<2?[.45,.5]:[i===4?1.36:.68,h]);
   m.box(0,y+h-.07,0,1.56,.12,1.56,C.white);for(const a of [-1,1])for(const b of [-1,1])m.prism(a*.68,y,b*.68,.2,h,8,C.white,3,{cell:[.2,.5]});y+=h});
  m.box(0,y,0,1.86,.16,1.86,C.white);m.box(0,y+.16,0,1.78,.2,1.78,C.marble,3,[.2,.2]);m.hip(0,y+.3,0,1.5,.34,1.5,C.tile,.02);

  // Baptistery of San Giovanni
  L(7);m.prism(0,0,0,2.15,.14,8,C.white);m.prism(0,.1,0,2.0,1.55,8,C.white,14,{cell:[.5,.78]});m.prism(0,1.65,0,2.08,.1,8,C.white);m.prism(0,1.75,0,1.92,.6,8,C.white,3,{cell:[.5,.6]});m.prism(0,2.35,0,2.04,.1,8,C.white);
  m.prism(0,2.45,0,1.98,1.05,8,[236,228,212],16,{r2:.32,cell:[.5,.2]});m.prism(0,3.5,0,.24,.42,8,C.white,6,{cell:[.2,.42]});m.prism(0,3.92,0,.3,.3,8,C.white,0,{r2:0});finial(0,4.28,0,.08);
  for(const [x,z] of [[1.9,0],[0,1.9],[0,-1.9]])m.box(x,.1,z,x?.1:.56,.98,x?.56:.1,C.gold,17,[.28,.2]);

  // Palazzo Vecchio and its square
  L(3);plaza(-1.6,-.2,9.4,6.4,[206,150,112]);
  m.box(1.1,0,.2,3.7,3.3,3.1,[206,172,122],4,[.62,1.08]);m.box(1.1,3.3,.2,4.06,.12,3.46,[214,182,134]);m.box(1.1,3.42,.2,4.06,.5,3.46,[210,176,126],6,[.29,.5]);merlons(1.1,3.92,.2,4.0,3.4,[214,182,134]);m.hip(1.1,3.9,.2,3.4,.45,2.8,C.tile,0);
  m.box(.1,3.6,1.1,.86,3.3,.86,[204,170,120],12);m.box(.1,6.9,1.1,1.2,.42,1.2,[212,180,130],6,[.24,.42]);merlons(.1,7.32,1.1,1.16,1.16,[214,182,134],.17,.17);
  for(const a of [-1,1])for(const b of [-1,1])m.prism(.1+a*.28,7.3,1.1+b*.28,.1,.7,8,[214,182,134]);m.box(.1,8.0,1.1,.86,.12,.86,[214,182,134]);m.hip(.1,8.12,1.1,.8,.6,.8,C.tile3,.02);finial(.1,8.8,1.1,.09);
  for(let i=0;i<14;i++){const p=a=>[-.355,5.6+Math.sin(a)*.27,1.1+Math.cos(a)*.27];m.quad([p(i/14*TAU),p((i+1)/14*TAU),[-.355,5.6,1.1]],[1,5.6,1.1],C.white)}
  // Loggia dei Lanzi, a fountain and the David
  m.arcade(-3.9,-1.0,0,1.9,3.1,.3,[[-3.72,-2.92,.95,.4],[-2.85,-2.05,.95,.4],[-1.98,-1.18,.95,.4]],[222,204,172]);m.box(-2.45,0,4.1,2.9,1.9,1.6,[196,170,134],0,undefined,true);m.box(-2.45,1.9,3.8,3.05,.16,2.0,C.white);
  m.prism(-2.2,.03,-1.5,.62,.2,8,C.white);m.prism(-2.2,.2,-1.5,.54,.04,8,[96,132,150]);m.box(-2.2,.2,-1.5,.18,.75,.18,C.white);m.ball(-2.2,1.05,-1.5,.13,C.white);
  m.box(-1.15,0,.9,.22,.34,.22,C.white);m.prism(-1.15,.34,.9,.075,.5,6,C.white,0,{r2:.09});m.ball(-1.15,.93,.9,.07,C.white);

  // Uffizi: two long wings and the river arch
  L(5);plaza(0,-.4,1.5,7.6,[218,200,170]);
  for(const s of [-1,1]){m.box(s*1.25,0,-.3,1.1,.92,6.8,[226,212,184],6,[.48,.92],false);m.box(s*1.25,.92,-.3,1.16,.07,6.86,[150,142,130]);m.box(s*1.25,.98,-.3,1.1,1.05,6.8,[240,226,194],13,[.48,1.05],false);m.box(s*1.25,2.03,-.3,1.2,.08,6.9,[150,142,130]);m.gable(s*1.25,2.1,-.3,1.1,.32,6.8,C.tile2,'z',[240,226,194])}
  m.box(0,1.12,2.86,1.45,.95,.5,[240,226,194],13,[.48,.95]);m.gable(0,2.08,2.86,1.45,.28,.5,C.tile2,'x',null,.04);
  m.arcade(-.72,.72,0,1.14,2.86,.5,[[-.42,.42,.6,.4]],[226,212,184]);

  // Santa Croce
  L(4);plaza(-6.1,0,6.4,4.2,[218,190,150]);
  m.box(.6,0,0,6.6,1.75,3.5,[214,178,132],15,[.8,1.75],false);for(const s of [1,-1]){m.quad([[-2.7,1.7,s*1.85],[3.9,1.7,s*1.85],[3.9,2.4,s*.9],[-2.7,2.4,s*.9]],[0,0,0],C.tile,1,6.6,1.1);for(let i=0;i<5;i++)m.gable(-2.0+i*1.35,1.75,s*1.5,.95,.5,.7,C.tile3,'z',[214,178,132],.04)}
  m.box(.6,1.75,0,6.6,1.05,1.85,[220,186,140],15,[.8,1.05],false);m.gable(.6,2.8,0,6.6,.62,1.85,C.tile,'x',[220,186,140],.07);
  m.box(4.2,0,0,1.2,2.6,4.4,[208,172,126],15,[.7,2.6],false);m.gable(4.2,2.6,0,1.2,.5,4.4,C.tile3,'z',[208,172,126]);
  m.box(-2.82,0,0,.3,2.1,3.8,C.white,3,[.62,.7]);m.box(-2.82,2.1,0,.3,.95,2.1,C.white,3,[.52,.9],false);m.gable(-2.82,3.05,0,.3,.95,2.1,C.white,'x',C.white,.05,0);
  for(const z of [-1.05,1.05]){m.box(-2.9,0,z,.26,3.35,.2,C.white,3,[.2,.5]);m.prism(-2.9,3.35,z,.14,.45,4,C.white,0,{r2:0})}rose(-2.99,2.45,0,.34,'x');for(const [z,h] of [[0,1.0],[-1.35,.78],[1.35,.78]]){m.box(-2.99,0,z,.08,h,.42,[80,50,36]);m.gable(-3.0,h,z,.12,.28,.52,C.gold,'x',C.white,.02,8)}
  m.box(3.2,0,-1.7,.78,4.0,.78,[222,190,146],15,[.39,.8]);m.box(3.2,4,-1.7,.92,.1,.92,C.white);m.prism(3.2,4.1,-1.7,.5,1.5,4,[196,120,84],0,{r2:0});
  m.box(1.2,0,2.55,1.4,1.1,1.0,[232,214,180],6,[.35,1.1]);m.dome(1.2,1.15,2.55,.52,12,C.tile,5,{point:0,rows:6});m.prism(1.2,1.62,2.55,.1,.24,8,C.white);

  // Ponte Vecchio, with Vasari's corridor along the upstream side
  L(2);const pz=[-3.3,3.3],spans=[[-2.35,-.95,-.62,.78],[-.7,.7,-.62,.86],[.95,2.35,-.62,.78]];
  m.at(-8,20+(riverZ(-8)-20),Math.PI/2,0);m.arcade(pz[0],pz[1],-1.2,.42,0,1.9,spans,[214,180,134]);
  for(const x of [-.82,.82,-2.45,2.45])for(const s of [-1,1])m.prism(x,-1.2,s*1.0,.2,.95,6,[206,172,128]);
  for(const s of [-1,1]){let u=-2.95;while(u<2.75){const w=.42+rnd()*.24;if(u+w/2>-.52&&u+w/2<.42){u+=w;continue}const c=pick([[238,196,112],[232,170,98],[244,214,150],[222,146,92],[240,186,128]]),h=.78+rnd()*.34,z=s*.74;
    m.box(u+w/2,.42,z,w,h,.62,c,2,[.24,.4],false);m.gable(u+w/2,.42+h,z,w,.17,.62,pick(TILES),'x',c,.03);m.box(u+w/2,.24+rnd()*.12,s*1.14,w*.86,.5,.26,c.map(v=>v*.93),2,[.24,.4]);m.quad([[u,.9,s*1.0],[u+w,.9,s*1.0],[u+w,.8,s*1.3],[u,.8,s*1.3]],[0,-3,0],C.tile3,1,w,.3);u+=w+.015}}
  m.arcade(-.55,.45,.42,1.02,-.86,.28,[[-.47,-.19,.62,.2],[-.13,.15,.62,.2],[.2,.42,.62,.18]],[238,206,150]);m.box(0,1.32,-.78,6.5,.36,.46,[246,222,170],13,[.34,.36],false);m.gable(0,1.68,-.78,6.5,.14,.46,C.tile2,'x',[246,222,170],.03);
  m.box(.16,.42,.86,.12,.5,.12,C.white);m.ball(.16,1.0,.86,.1,C.gold,8);
  for(const [bx,n] of [[9.2,5],[-17,3]]){m.place(nearest(bx,21)).at(bx,riverZ(bx),Math.PI/2,0);const w=5.4/n,sp=[];for(let i=0;i<n;i++)sp.push([-2.7+i*w+.16,-2.7+(i+1)*w-.16,-.55,.62]);m.arcade(-3.2,3.2,-1.2,.24,0,1.0,sp,[222,196,154]);for(const s of [-1,1])m.box(0,.24,s*.47,6.4,.16,.07,[230,206,166])}

  // the workshop
  L(0);m.at(-2,26.4,-.12,0);plaza(0,.3,4.6,3.6,[214,178,134]);
  m.box(-.5,0,-.3,1.9,1.35,1.4,[240,196,122],2,[.47,.62],false);m.gable(-.5,1.35,-.3,1.9,.5,1.4,C.tile2,'x',[240,196,122]);m.box(1.02,0,-.35,1.15,.92,1.25,[226,164,112],2,[.47,.62],false);m.gable(1.02,.92,-.35,1.15,.38,1.25,C.tile,'z',[226,164,112]);
  m.box(-.95,1.45,-.45,.2,.72,.2,[216,170,110]);m.box(-.95,2.15,-.45,.28,.06,.28,C.tile3);m.box(-.75,0,.42,.62,.72,.06,[82,52,38]);m.quad([[-1.4,.72,1.0],[.05,.72,1.0],[.05,.96,.4],[-1.4,.96,.4]],[0,0,0],[46,72,140],18,6,1);
  for(const x of [-1.35,0])m.box(x,0,.97,.045,.74,.045,[92,62,44]);m.box(.42,.78,.52,.05,.05,.4,[60,44,36]);m.quad([[.42,.25,.55],[.42,.25,.72],[.42,.8,.72],[.42,.8,.55]],[1,.5,.6],C.gold,8);
  m.box(-.5,0,1.05,.62,.26,.24,[126,84,54]);for(let i=0;i<5;i++)m.prism(-.72+i*.11,.26,1.05,.035,.05+i%3*.03,7,C.gold,8);m.prism(.75,0,.8,.17,.28,9,[186,104,68],0,{r2:.2});m.ball(.75,.42,.8,.23,[92,110,66],7,8);m.prism(1.35,0,.75,.14,.24,9,[186,104,68],0,{r2:.17});m.ball(1.35,.36,.75,.18,[196,120,60],7,8);

  // Porta San Niccolò
  L(1);plaza(0,.2,3.4,2.6);m.arcade(-.95,.95,0,1.75,0,1.15,[[-.42,.42,.75,.42]],[202,170,126]);
  m.box(0,1.75,.45,1.9,2.4,.25,[204,172,128],15,[.95,1.2]);for(const s of [-1,1])m.box(s*.8,1.75,-.1,.3,2.4,.95,[202,170,126],12);for(const yy of [1.75,2.95])m.box(0,yy,-.05,1.5,.1,.9,[186,152,110]);
  m.box(0,4.15,0,1.98,.14,1.2,[214,184,140]);merlons(0,4.29,0,1.9,1.12,[210,178,134],.2,.26);
  for(const s of [-1,1])m.box(s*1.7,0,0,1.5,.95,.36,[198,166,124],12);

  // Palazzo Pitti and the Boboli gardens
  L(9);plaza(0,-2.0,9.6,2.2,[216,184,140]);
  m.box(0,0,0,9.2,1.05,1.7,[212,174,120],4,[.66,1.05]);m.box(0,1.05,0,9.3,.08,1.8,[226,192,140]);m.box(0,1.12,0,7.4,.95,1.7,[214,178,124],4,[.66,.95]);m.box(0,2.07,0,7.5,.08,1.8,[226,192,140]);m.box(0,2.14,0,3.9,.85,1.7,[216,180,128],4,[.66,.85]);m.box(0,2.98,0,4.0,.08,1.8,[226,192,140]);m.hip(0,3.05,0,3.7,.32,1.5,C.tile,0);
  for(const s of [-1,1])m.hip(s*2.85,2.14,0,1.8,.24,1.5,C.tile,0);
  const gy=(x,z)=>ground(-18+x,30.5+z);
  for(let r=0;r<3;r++)for(let i=0;i<9;i++){const a=(i+.5)/9*Math.PI,x=Math.cos(a)*(1.5+r*.5),z=2.6+Math.sin(a)*(1.3+r*.45);m.box(x,gy(x,z)-.1,z,.42,.24+r*.1,.24,[96,112,70],7)}
  m.prism(0,gy(0,2.8)-.05,2.8,.5,.2,12,C.white);m.prism(0,gy(0,2.8)+.1,2.8,.42,.06,12,[104,142,160]);m.prism(0,gy(0,2.8)+.1,2.8,.06,.75,6,C.white,0,{r2:.02});
  for(const sx of [-1,1])for(let i=0;i<4;i++)for(let j=0;j<2;j++){const x=sx*(3.1+j*1.15),z=1.9+i*1.1;m.box(x,gy(x,z)-.12,z,.9,.26,.8,[104,120,74],7);m.box(x,gy(x,z)-.02,z,.55,.2,.46,j^i&1?[190,96,74]:[212,170,84],7)}

  // San Miniato al Monte
  L(10);m.at(28.5,42,2.62,ground(28.5,42)-.25);
  m.box(0,-.6,.6,5.2,.75,4.6,[206,176,132],12);m.box(0,.12,.9,2.3,1.2,3.0,[222,196,152],15,[.75,1.2],false);m.gable(0,2.1,.9,1.15,.42,3.0,C.tile,'z',C.white);m.box(0,1.2,.9,1.15,.9,3.0,[226,200,158],15,[.75,.9],false);for(const s of [-1,1])m.quad([[s*1.24,1.28,-.6],[s*1.24,1.28,2.4],[s*.57,1.68,2.4],[s*.57,1.68,-.6]],[0,0,.9],C.tile,1,3,.8);
  m.box(0,.12,-.68,2.5,1.24,.2,C.white,14,[.5,1.24]);m.box(0,1.36,-.68,1.3,.85,.2,C.white,3,[.43,.42],false);m.gable(0,2.2,-.68,1.3,.45,.2,C.white,'z',C.white,.04,0);m.box(0,1.62,-.8,.36,.42,.04,C.gold,8);m.box(0,2.62,-.68,.05,.34,.05,C.gold,8);
  m.box(1.62,.12,1.9,.78,3.1,.78,[208,172,124],15,[.39,.78]);merlons(1.62,3.22,1.9,.76,.76,[212,178,130],.16,.18);
  for(let i=0;i<9;i++)m.box(0,-.7-i*.13,-1.9-i*.24,1.9,.8,.26,[224,202,166]);

  // quieter churches that belong to their neighbourhoods
  const church=(x,z,rot,l,w,h,dome)=>{m.place(nearest(x,z)).at(x,z,rot,0);m.box(0,0,0,l,h,w,[226,192,146],15,[.8,h],false);m.gable(0,h,0,l,.5,w,C.tile,'x',[226,192,146]);m.box(-l/2-.08,0,0,.16,h+.25,w+.1,[216,180,134],12);m.gable(-l/2-.08,h+.25,0,.16,.55,w+.1,[216,180,134],'x',[216,180,134],.03,0);
   m.box(l*.28,0,0,w,h*.92,w*1.7,[222,188,142],15,[.8,h],false);m.gable(l*.28,h*.92,0,w,.42,w*1.7,C.tile3,'z',[222,188,142]);if(dome){m.prism(l*.28,h,0,dome,.9,8,[232,206,164],15,{cell:[.6,.9]});const t=m.dome(l*.28,h+.9,0,dome*1.02,12,C.tile,5,{point:.15,rows:8});m.prism(l*.28,t-.05,0,.15,.4,8,C.white);m.prism(l*.28,t+.35,0,.18,.24,8,C.white,0,{r2:0})}
   m.box(l*.42,0,-w*.8,.6,h+1.6,.6,[210,174,128],15,[.3,.7]);m.prism(l*.42,h+1.6,-w*.8,.42,.8,4,C.tile3,0,{r2:0})};
  church(-9,-19,.05,6.2,2.2,2.1,1.25);church(-25,2,.12,6.2,2.2,2.0,0);church(-9.6,29.2,-1.45,3.2,1.5,1.5,.7);

  // city walls
  for(let i=0;i<72;i++){const a=i/72*TAU,b=(i+1)/72*TAU,p=t=>[Math.cos(t)*37.5,10+Math.sin(t)*34],[x,z]=p(a),[X,Z]=p(b),mx=(x+X)/2,mz=(z+Z)/2;if(Math.abs(mz-riverZ(mx))<HALF+1.3||Math.abs(z-riverZ(x))<HALF+.7)continue;
   const l=Math.hypot(X-x,Z-z),g=ground(mx,mz);m.place(nearest(mx,mz)).at(mx,mz,-Math.atan2(Z-z,X-x),g-.5);m.box(0,0,0,l,1.5,.3,[206,174,130],12);for(let u=-l/2+.15;u<l/2;u+=.36)m.box(u,1.5,0,.2,.16,.3,[210,180,136]);
   if(i%4===0){m.at(x,z,-Math.atan2(Z-z,X-x),g-.5);m.box(0,0,0,.95,2.5,.95,[202,168,124],12);merlons(0,2.5,0,.95,.95,[210,178,134],.18,.2)}}

  // planting
  const cypress=(x,z,h)=>{m.at(x,z,rnd()*3,ground(x,z)-.1);const c=C.cypress.map(v=>v*(.85+rnd()*.4)),r=h*.13;m.prism(0,.1,0,r*.75,h*.28,7,c,7,{r2:r,round:true,cap:false});m.prism(0,.1+h*.28,0,r,h*.4,7,c,7,{r2:r*.66,round:true,cap:false});m.prism(0,.1+h*.68,0,r*.66,h*.34,7,c,7,{r2:0,round:true})};
  const tree=(x,z,s,c)=>{m.at(x,z,rnd()*3,ground(x,z)-.06);const k=c.map(v=>v*(.86+rnd()*.34));m.prism(0,0,0,.05*s,.4*s,5,[96,74,56],0,{cap:false});m.ball(0,.62*s,0,.36*s,k,7,8);m.ball(.2*s,.5*s,.1*s,.26*s,k,7,6);m.ball(-.18*s,.52*s,-.1*s,.25*s,k,7,6)};
  const pine=(x,z,s)=>{m.at(x,z,rnd()*3,ground(x,z)-.06);m.prism(0,0,0,.06*s,1.15*s,5,[122,86,62],0,{cap:false});m.prism(0,1.0*s,0,.3*s,.26*s,9,C.pine,7,{r2:.72*s,round:true,cap:false});m.prism(0,1.26*s,0,.72*s,.3*s,9,C.pine,7,{r2:.2*s,round:true})};
  m.place(9);for(let i=0;i<9;i++)for(const s of [-1,1])cypress(-18+s*.75*1.0+s*1.9,33+i*.62,1.1+rnd()*.3);for(let i=0;i<54;i++){const x=-24+rnd()*12,z=33+rnd()*6;if(Math.abs(x+18)>2.8&&Math.abs(x+18)<5.6&&z<36.6||Math.abs(x+18)<2.7)continue;rnd()<.5?tree(x,z,1,C.pine):cypress(x,z,1.3)}
  m.place(10);for(let i=0;i<16;i++){const a=i/16*TAU,x=28.5+Math.cos(a)*4.8,z=42+Math.sin(a)*4.6;if(a>.5&&a<3.1)continue;cypress(x,z,1.7+rnd()*.7)}for(let i=0;i<30;i++){const x=21+rnd()*16,z=34+rnd()*15;if(Math.hypot(x-28.5,z-42)<5.8||z>43&&Math.abs(x-32)<7||Math.hypot(x/37.5,(z-10)/34)<1.04)continue;rnd()<.45?cypress(x,z,1.3+rnd()*.6):tree(x,z,1+rnd()*.4,C.olive)}
  m.place(255);
  for(let i=0,k=0;i<4000&&k<560;i++){const a=rnd()*TAU,r=1.08+rnd()*rnd()*2.1,x=Math.cos(a)*37.5*r,z=10+Math.sin(a)*34*r;if(Math.abs(z-riverZ(x))<HALF+1||Math.hypot(x-28.5,z-42)<9||noise(x*.12,z*.12)<.44)continue;k++;const t=rnd();t<.3?cypress(x,z,1.5+rnd()*.9):t<.9?tree(x,z,1+rnd()*.6,rnd()<.6?C.olive:C.pine):pine(x,z,1.1+rnd()*.5)}
  for(let k=0;k<9;k++){const x0=-62+k*15+rnd()*5,z0=k%2?52+rnd()*14:-36-rnd()*16;for(let i=0;i<9;i++){const x=x0+i*.9,z=z0+Math.sin(i*.4+k)*1.4;if(Math.hypot(x-28.5,z-42)>9&&Math.abs(z-riverZ(x))>5)cypress(x,z,1.7+rnd()*.3)}}
  for(let k=0;k<24;k++){const a=rnd()*TAU,r=1.25+rnd()*1.2,x=Math.cos(a)*37.5*r,z=10+Math.sin(a)*34*r;if(Math.abs(z-riverZ(x))<6||Math.hypot(x-28.5,z-42)<10)continue;const g=ground(x,z)-.2;m.at(x,z,rnd()*3,g);m.box(0,0,0,1.7,1.25,1.1,pick(WALLS),2,[.42,.6],false);m.gable(0,1.25,0,1.7,.36,1.1,C.tile2,'x',C.stone);m.box(.95,0,-.2,.6,2,.6,pick(WALLS),2,[.3,.6],false);m.hip(.95,2,-.2,.6,.24,.6,C.tile,.06)}
  // boats on the Arno
  for(const [x,o,r,c] of [[1.5,.6,.2,[46,72,140]],[-13,-.8,-.1,[176,78,52]],[14.5,.4,.05,[214,166,74]],[-24,.7,.12,[238,222,190]]]){m.at(x,riverZ(x)+o,r,WATER-.05);const w=[122,82,54];for(const s of [-1,1]){m.quad([[-.6,0,s*.12],[.6,0,s*.12],[.72,.2,s*.2],[-.7,.2,s*.2]],[0,.1,0],w);m.quad([[.6,0,s*.12],[.98,.24,0],[.72,.2,s*.2]],[0,.1,0],w);m.quad([[-.6,0,s*.12],[-.95,.24,0],[-.7,.2,s*.2]],[0,.1,0],w)}m.quad([[-.7,.12,.17],[.72,.12,.17],[.72,.12,-.17],[-.7,.12,-.17]],[0,-1,0],[92,62,44]);m.box(.05,.1,0,.03,1.15,.03,[92,66,46]);m.quad([[.07,.3,0],[.62,.34,.1],[.07,1.2,0]],null,c)}
  return m.done();
 }
 // Blurred roofline: one texture lookup gives soft contact shade in the streets
 function heights(mesh){
  const N=256,S=.42,h=new Float32Array(N*N),f=mesh.floats,ix=mesh.index;
  for(let i=0;i<ix.length;i+=3){let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9,y=0;for(let k=0;k<3;k++){const j=ix[i+k]*8,x=f[j]/S+N/2,z=(f[j+2]-9)/S+N/2;x0=Math.min(x0,x);x1=Math.max(x1,x);z0=Math.min(z0,z);z1=Math.max(z1,z);y+=f[j+1]/3}
   if(x1-x0>40||z1-z0>40)continue;for(let a=Math.max(0,Math.round(x0));a<=Math.min(N-1,Math.round(x1)-0);a++)for(let b=Math.max(0,Math.round(z0));b<=Math.min(N-1,Math.round(z1));b++)h[b*N+a]=Math.max(h[b*N+a],y)}
  const g=new Float32Array(h.length);for(let r=0;r<2;r++){for(let b=0;b<N;b++)for(let a=0;a<N;a++){let t=0,w=0;for(let k=-2;k<=2;k++){const q=a+k;if(q>=0&&q<N){t+=h[b*N+q];w++}}g[b*N+a]=t/w}for(let b=0;b<N;b++)for(let a=0;a<N;a++){let t=0,w=0;for(let k=-2;k<=2;k++){const q=b+k;if(q>=0&&q<N){t+=g[q*N+a];w++}}h[b*N+a]=t/w}}
  return {N,S,data:Uint8Array.from(h,v=>Math.min(255,v*24))};
 }
 // ---- shaders
 const LIB=`#version 300 es
 precision highp float;precision highp int;precision highp sampler2DShadow;
 float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
 float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
 float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*ns(p);p=p*2.03+vec2(17.,9.);a*=.5;}return s;}
 vec3 tone(vec3 x){x*=.62;x=clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);return pow(x,vec3(1./2.2));}
 uniform vec3 uEye,uSun,uSunC,uSky,uGnd,uHaze,uTop,uLow;uniform float uNight,uTime;
 float star(vec2 p,float r){float a=atan(p.y,p.x),d=length(p);float k=mix(.36,1.,pow(abs(cos(a*4.)),2.6));return smoothstep(r*k,r*k*.62,d);}
 vec3 skyc(vec3 d,bool full){
  float y=max(d.y,0.),s=max(dot(d,normalize(uSun)),0.);
  vec3 c=mix(uLow,uTop,pow(smoothstep(0.,.30,y),.62));
  c+=uSunC*(.10*pow(s,7.)+.16*pow(s,60.))*(1.-uNight*.4);
  if(!full)return c;
  vec2 q=d.xz/(d.y+.13);float n=fbm(q*1.15+vec2(uTime*.004,0.)),m=fbm(q*2.6+7.);
  float cl=smoothstep(.56,.84,n+.24*m)*smoothstep(.01,.10,d.y);
  float lit=clamp(.55+.9*(fbm(q*1.15+vec2(uTime*.004,0.)+normalize(uSun).xz*-.22)-n)*-1.6,0.,1.);
  vec3 cc=mix(mix(uTop,uLow,.72),uLow*1.12+uSunC*.10,lit);c=mix(c,cc,cl*mix(.8,.3,uNight));
  if(uNight>.01){vec2 a=vec2(atan(d.x,-d.z)*17.,asin(clamp(d.y,-1.,1.))*19.);vec2 id=floor(a);a=fract(a)-.5;float r=h21(id);vec2 o=(vec2(h21(id+3.),h21(id+8.))-.5)*.5;
   float t=star(a-o,mix(.07,.2,r*r))*step(.28,r)*smoothstep(.03,.09,d.y);c=mix(c,vec3(1.5,.80,.16)*(.8+.2*sin(uTime*.9+r*40.)),uNight*t);
   float mo=length(d-normalize(vec3(-.52,.15,-.84)));c+=uNight*(smoothstep(.030,.027,mo)*vec3(1.25,.98,.55)+.20*exp(-mo*9.)*vec3(.8,.8,.7));}
  float az=atan(d.x,-d.z);
  for(int i=0;i<3;i++){float f=float(i),h=.044-.014*f+(.022-.004*f)*(ns(vec2(az*(3.+f*1.9)+f*13.,f))-.5)*2.+.006*ns(vec2(az*21.,f+4.));float e=smoothstep(h+.0016,h-.0016,d.y);vec3 r=mix(mix(uTop*1.1,uLow,.55-.14*f),uHaze,.35);c=mix(c,r*(1.-.05*f),e*(.72+.06*f));}
  return c;}
 `;
 const VS=`#version 300 es
 precision highp float;layout(location=0)in vec3 p;layout(location=1)in vec3 n;layout(location=2)in vec4 c;layout(location=3)in vec2 t;layout(location=4)in vec2 k;
 uniform mat4 uVP;out vec3 vP,vN,vC;out vec2 vT;flat out float vS;flat out int vM,vL;
 void main(){vP=p;vN=n;vC=pow(c.rgb,vec3(2.2));vS=c.a;vT=t;vM=int(k.x+.5);vL=int(k.y+.5);gl_Position=uVP*vec4(p,1.);}`;
 const FS=LIB+`in vec3 vP,vN,vC;in vec2 vT;flat in float vS;flat in int vM,vL;out vec4 o;
 uniform float uClip;uniform vec4 uPl[11];uniform mat4 uSM;uniform sampler2DShadow uSh;uniform sampler2D uH;
 float bx(vec2 p,vec2 h,vec2 a){vec2 d=smoothstep(h+a,h-a,abs(p));return d.x*d.y;}
 float arch(vec2 p,float w,float b,float s,vec2 a){float r=bx(p-vec2(0.,(b+s)*.5),vec2(w,(s-b)*.5),a);vec2 q=(p-vec2(0.,s))/vec2(w,w*1.25);return max(r,smoothstep(1.+a.x/w,1.-a.x/w,length(q))*step(s,p.y));}
 float gl(float x,float w){float f=fwidth(x);float d=abs(fract(x-.5)-.5);return smoothstep(w+f,w,d)*clamp(1.4-f*1.8,0.,1.);}
 float riv(float x){float a=abs(x);return 20.+1.5*sin(x*.045+.6)+(a>40.?sin((a-40.)*.04)*7.*sign(x):0.);}
 void main(){
  if(vP.y<uClip)discard;
  if(vM==9&&abs(vP.z-riv(vP.x))<${HALF.toFixed(2)})discard;
  vec3 N=normalize(vN),V=uEye-vP;float dist=length(V);V/=dist;vec3 c=vC,glow=vec3(0.);float gold=0.,line=0.,hole=0.;
  vec2 f=fract(vT),id=floor(vT),a=fwidth(vT)*.7+.004;float far=clamp(1.5-max(a.x,a.y)*2.6,0.,1.);
  float wear=fbm(vP.xz*1.7+vP.y*2.3);
  if(vM==1){vec2 t=vT/vec2(.115,.17);vec2 w=fwidth(t);float k=clamp(1.3-w.x*1.5,0.,1.);float s=sin(t.x*6.283)*.5+.5;c*=mix(1.,.68+.46*s,k);c*=mix(1.,.86+.2*fract(t.y),clamp(1.3-w.y*1.5,0.,1.));
   c*=mix(1.,.76+.48*h21(floor(t)),k*.8);c*=.80+.42*wear;c=mix(c,vec3(.34,.27,.17),.22*smoothstep(.55,.8,fbm(vP.xz*.9+3.)));line=(1.-s)*k*.6;}
  else if(vM==2){c*=.84+.32*wear;c=mix(c,c*vec3(.72,.66,.62),smoothstep(.5,.0,vT.y)*.5);float r=h21(id+vS*91.);
   if(id.y<.5){float d=arch(f-vec2(.5,0.),.27,-.1,.48,a)*step(.42,r);hole=d;c=mix(c,vec3(.10,.055,.035),d*.92);}
   else{vec2 q=f-vec2(.5,.52);float w=bx(q,vec2(.145,.25),a)*step(.1,r),fr=bx(q,vec2(.20,.31),a)*step(.1,r);c=mix(c,c*1.25,fr*.6);
    float sh=(bx(q-vec2(.24,0.),vec2(.08,.25),a)+bx(q+vec2(.24,0.),vec2(.08,.25),a))*step(.45,r);vec3 sc=vS<.33?vec3(.10,.15,.26):vS<.66?vec3(.24,.10,.06):vec3(.16,.15,.10);c=mix(c,sc,sh*.85);
    c=mix(c,vec3(.045,.045,.06),w);hole=w;glow+=uNight*w*step(.52,h21(id*1.7+vS*31.))*vec3(2.4,1.25,.38);line=fr;}}
  else if(vM==3){vec2 q=abs(f-.5);float u=max(q.x,q.y*1.0);vec3 G=vec3(.09,.135,.115),P=vec3(.62,.30,.25);float e=max(a.x,a.y);
   float r1=smoothstep(.40+e,.40,u)-smoothstep(.335,.335-e,u),r2=smoothstep(.25+e,.25,u)-smoothstep(.215,.215-e,u);float b=smoothstep(.47-e,.47,q.y);
   vec3 d=c*(.90+.16*wear);c=mix(d,G,r1*.86*far);c=mix(c,P,r2*.8*far);c=mix(c,P*.9,b*.55*far);c=mix(c,d*vec3(.86,.86,.84),(1.-far)*.6);line=max(r1,b);}
  else if(vM==4){vec2 g=vec2(vT.x*3.,vT.y*6.);g.x+=.5*mod(floor(g.y),2.);vec2 w=fwidth(g);float k=clamp(1.3-max(w.x,w.y)*1.5,0.,1.);vec2 q=abs(fract(g)-.5);float gr=max(smoothstep(.40,.5,q.x),smoothstep(.36,.5,q.y));
   c*=mix(1.,1.08-.46*gr,k)*mix(1.,.86+.28*h21(floor(g)),k);c*=.84+.32*wear;float w1=arch(f-vec2(.5,0.),.20,.24,.60,a),w2=arch(f-vec2(.5,0.),.28,.20,.60,a);c=mix(c,c*1.3,w2*.7);c=mix(c,vec3(.04,.04,.055),w1);c=mix(c,vec3(.5,.4,.28),w1*bx(f-vec2(.5,.5),vec2(.018,.4),a));hole=w1;glow+=uNight*w1*step(.4,h21(id+vS*9.))*vec3(2.2,1.15,.36);line=max(gr*k*.5,w2-w1);}
  else if(vM==5){float y=vT.y/.13,w=fwidth(y),k=clamp(1.3-w*1.4,0.,1.);c*=mix(1.,.84+.24*fract(y),k);vec2 g=vec2(vT.x/.16+.5*floor(y),y);c*=mix(1.,.84+.32*h21(floor(g)),k);c*=.80+.4*wear;line=smoothstep(.8,1.,fract(y))*k*.5;}
  else if(vM==6){c*=.9+.16*wear;float d=arch(f-vec2(.5,0.),.34,-.1,.52,a),r=arch(f-vec2(.5,0.),.42,-.1,.52,a);c=mix(c,vec3(.36,.34,.31),(r-d)*.6);vec3 in_=mix(vec3(.09,.06,.05),vec3(.22,.14,.09),f.y);c=mix(c,in_,d*.96);hole=d;glow+=uNight*d*vec3(.9,.46,.15)*(1.-f.y);line=r-d;}
  else if(vM==7){float n1=ns(vP.xz*9.+vP.y*7.),n2=ns(vP.xz*3.+vP.y*3.);c*=.62+.62*n1*.7+.34*n2;c+=vec3(.05,.045,.01)*n1;N=normalize(N+.5*(vec3(n1,n2,h21(floor(vP.xz*12.)))-.5));}
  else if(vM==8)gold=1.;
  else if(vM==9){float d=length(vec2(vP.x/37.5,(vP.z-10.)/34.));float city=smoothstep(1.04,.96,d);vec2 g=mat2(.9,.42,-.42,.9)*vP.xz*vec2(.075,.115)+1.5*vec2(ns(vP.xz*.045),ns(vP.zx*.05+4.))+.12*vec2(ns(vP.xz*.4),ns(vP.zx*.4));vec2 gi=floor(g);float r=h21(gi);vec2 e=abs(fract(g)-.5);
   vec3 A=vec3(.34,.31,.15),B=vec3(.52,.41,.21),D=vec3(.25,.26,.13),E=vec3(.42,.30,.18);vec3 q=r<.3?A:r<.55?B:r<.82?D:E;float an=r*6.28;float rows=dot(vP.xz,vec2(cos(an),sin(an)))*2.2;float rk=clamp(1.2-fwidth(rows)*1.4,0.,1.);
   q*=mix(1.,.80+.36*smoothstep(.2,.7,abs(fract(rows)-.5)*2.),rk);q=mix(q,vec3(.13,.16,.07),smoothstep(.44,.49,max(e.x,e.y)+.05*(ns(vP.xz*1.4)-.5))*.62);q*=.72+.6*fbm(vP.xz*.6);
   vec3 s=vec3(.50,.37,.24)*(.78+.4*fbm(vP.xz*2.4));float bo=smoothstep(1.,.9,length((vP.xz-vec2(-18.,37.))/vec2(7.4,5.4))+.1*ns(vP.xz*1.3));vec3 lawn=vec3(.26,.27,.12)*(.8+.5*fbm(vP.xz*1.8));s=mix(s,lawn,bo*uPl[9].z);c=mix(q,s,city);}
  else if(vM==10){vec2 g=vP.xz*vec2(2.6,2.6);float k=clamp(1.2-fwidth(g.x)*1.1,0.,1.);float l=max(gl(vP.x*.62,.035),gl(vP.z*.62,.035));c*=mix(1.,.9+.18*h21(floor(g*vec2(1.,2.))),k)*(.86+.26*wear);c=mix(c,vec3(.74,.68,.58),l*.75);line=l;}
  else if(vM==12){vec2 g=vec2(vT.x*2.4,vT.y*4.2);if(abs(N.y)<.5)g=vec2((abs(N.x)>.5?vP.z:vP.x)*2.6,vP.y*5.);g.x+=.5*mod(floor(g.y),2.);vec2 w=fwidth(g);float k=clamp(1.2-max(w.x,w.y)*1.3,0.,1.);vec2 q=abs(fract(g)-.5);c*=mix(1.,.82+.34*h21(floor(g)),k)*(1.-.22*k*max(smoothstep(.43,.5,q.x),smoothstep(.40,.5,q.y)));c*=.82+.36*wear;}
  else if(vM==13||vM==15){c*=.88+.24*wear;float t=vM==15?.66:.56,w=vM==15?.15:.15;float d=arch(f-vec2(.5,0.),w,.24,t,a),r=arch(f-vec2(.5,0.),w+.075,.19,t,a);c=mix(c,vM==15?c*.62:vec3(.34,.32,.29),(r-d)*.75);c=mix(c,vec3(.045,.05,.07),d);c=mix(c,vC,d*bx(f-vec2(.5,.45),vec2(.016,.3),a));hole=d;glow+=uNight*d*vec3(1.7,.9,.3)*step(.35,h21(id+vS*7.));line=r-d;}
  else if(vM==14){c*=.92+.12*wear;vec3 G=vec3(.08,.13,.11);float d=arch(f-vec2(.5,0.),.36,-.1,.56,a),r=arch(f-vec2(.5,0.),.43,-.1,.56,a);c=mix(c,G,(r-d)*.9*far);vec2 q=abs(f-vec2(.5,.36));float s=bx(q,vec2(.2,.26),a)-bx(q,vec2(.16,.215),a);c=mix(c,G,s*.8*far);c=mix(c,G,smoothstep(.95-a.y,.95,f.y)*.8*far);line=max(r-d,s);}
  else if(vM==16){float l=gl(vT.x,.05)+.6*gl(vT.y,.06);c*=(.86+.2*wear);c=mix(c,c*.55,clamp(l,0.,1.)*.6);line=l;}
  else if(vM==17){vec2 q=abs(f-.5);float r=smoothstep(.36,.42,max(q.x,q.y));gold=1.;N=normalize(N+.35*vec3(ns(vT*17.)-.5,ns(vT*13.+5.)-.5,ns(vT*19.)-.5)*(1.-r));}
  else if(vM==18)c=mix(c,vec3(.86,.78,.62),step(.5,fract(vT.x*.5+.01))*.95);
  else c*=.88+.2*wear;
  // the unpainted city: warm plaster and a red sinopia drawing
  float pr=1.,edge=0.;
  if(vL<11){vec4 P=uPl[vL];float w=length(vP.xz-P.xy)/P.w+.16*(fbm(vP.xz*1.1+vP.y*.6)-.5)+vP.y*.012;float t=P.z*1.9-.12;pr=smoothstep(t+.02,t-.02,w);if(P.z>=1.)pr=1.;if(P.z<=0.)pr=0.;edge=smoothstep(.1,0.,abs(w-t))*step(.001,P.z)*step(P.z,.999);
   vec3 pl=vec3(.80,.665,.50)*(.86+.24*wear);if(vM==1||vM==5)pl*=vec3(.95,.86,.76);if(vM==7)pl*=vec3(.82,.79,.68);pl=mix(pl,vec3(.42,.16,.075),clamp(line*.6+hole*.55,0.,.78));c=mix(pl,c,pr);gold*=pr;glow*=pr;}
  // light
  vec3 L=normalize(uSun);float nl=dot(N,L);vec4 q=uSM*vec4(vP+normalize(vN)*.07,1.);vec3 s=q.xyz*.5+.5;float sh=1.;
  if(s.x>0.&&s.x<1.&&s.y>0.&&s.y<1.&&s.z<1.){sh=0.;float j=h21(gl_FragCoord.xy)*6.283;mat2 R=mat2(cos(j),sin(j),-sin(j),cos(j));const vec2 D[6]=vec2[6](vec2(.1,.2),vec2(-.7,.4),vec2(.6,-.6),vec2(.8,.5),vec2(-.4,-.8),vec2(-.1,.9));for(int i=0;i<6;i++)sh+=texture(uSh,vec3(s.xy+R*D[i]*.00072,s.z-.0007));sh/=6.;}
  float hh=texture(uH,(vP.xz-vec2(0.,9.))/${(256*.42).toFixed(2)}+.5).r*255./24.;float ao=clamp(1.-.46*max(0.,hh-vP.y+.1),.34,1.);if(vM==9)ao=clamp(1.-.5*hh,.4,1.);ao=mix(ao,1.,.35*max(N.y,0.));
  vec3 amb=mix(uGnd,uSky,N.y*.5+.5)*ao+uSunC*.055*max(0.,dot(N,-L*vec3(1.,-.2,1.)))*ao;
  vec3 col=c*(amb+uSunC*max(nl,0.)*sh);
  if(vM==7)col+=c*uSunC*.18*sh*pow(max(0.,dot(-V,L)),2.);
  if(gold>0.){vec3 R=reflect(-V,N);vec3 g=vec3(1.,.60,.20);vec3 e=skyc(normalize(R+vec3(0.,.15,0.)),false);col=mix(col,g*(e*.8+uSunC*(.25*max(nl,0.)+1.4*pow(max(dot(R,L),0.),24.))*sh+.10),gold);}
  col*=mix(vec3(1.),vec3(.95,.92,.9),hole*.2);
  col+=glow;
  col+=edge*vec3(2.6,1.55,.42)*(.55+.45*h21(floor(vP.xz*22.)+floor(vP.y*22.)));
  // sfumato
  float z=max(dist-46.,0.);float hz=1.-exp(-z*.0092-z*z*.00004);hz*=mix(1.,.72,smoothstep(0.,14.,vP.y));vec3 hc=mix(uHaze,uLow,.3)+uSunC*.05*pow(max(dot(-V,L),0.),4.);hc=mix(hc,mix(uTop,uHaze,.62),smoothstep(70.,190.,dist)*.7);col=mix(col,hc,clamp(hz,0.,.95));
  o=vec4(tone(col),1.);}`;
 const QV=`#version 300 es
 precision highp float;out vec2 q;void main(){q=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2))*2.-1.;gl_Position=vec4(q,1.,1.);}`;
 const SF=LIB+`in vec2 q;out vec4 o;uniform vec3 uR,uU,uF;void main(){vec3 d=normalize(uF+uR*q.x+uU*q.y);o=vec4(tone(skyc(d,true)),1.);}`;
 const WV=`#version 300 es
 precision highp float;layout(location=0)in vec3 p;uniform mat4 uVP;out vec3 vP;out vec4 vQ;void main(){vP=p;vQ=uVP*vec4(p,1.);gl_Position=vQ;}`;
 const WF=LIB+`in vec3 vP;in vec4 vQ;out vec4 o;uniform sampler2D uR;uniform sampler2DShadow uSh;uniform mat4 uSM;
 void main(){vec3 V=uEye-vP;float d=length(V);V/=d;vec2 p=vP.xz;float t=uTime*.16;float k=clamp(1.-d/120.,.12,1.);
  vec2 g=vec2(ns(p*vec2(1.6,4.6)+vec2(t*2.,t))-.5,ns(p*vec2(1.8,5.2)+vec2(-t,t*1.7)+9.)-.5)+.5*vec2(ns(p*vec2(5.,13.)+t*3.)-.5,ns(p*vec2(5.,13.)-t*3.+4.)-.5);
  vec3 N=normalize(vec3(g.x*.16*k,1.,g.y*.24*k));vec2 s=vQ.xy/vQ.w*.5+.5;vec3 r=pow(texture(uR,clamp(s+N.xz*vec2(.10,.20),.002,.998)).rgb,vec3(2.2));r=r/(1.02-r*.62);
  float fr=.10+.90*pow(1.-max(dot(N,V),0.),3.2);vec3 deep=mix(vec3(.10,.17,.17),vec3(.012,.03,.07),uNight)*(.8+.5*fbm(p*.7));deep+=uLow*.06*(1.-uNight*.6);
  vec4 q=uSM*vec4(vP,1.);vec3 sp=q.xyz*.5+.5;float sh=texture(uSh,vec3(sp.xy,sp.z-.0015));
  vec3 L=normalize(uSun);vec3 c=mix(deep*(.55+.6*sh),r,clamp(fr+.16,0.,.92));c+=uSunC*.9*pow(max(dot(reflect(-V,N),L),0.),110.)*sh;
  float z=max(d-46.,0.);float hz=1.-exp(-z*.0092-z*z*.00004);c=mix(c,mix(uHaze,uLow,.3),clamp(hz,0.,.95));o=vec4(tone(c),1.);}`;
 // ---- maths
 const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],norm=a=>{const l=Math.hypot(...a)||1;return a.map(v=>v/l)},crs=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const mul=(a,b)=>{const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)for(let k=0;k<4;k++)o[c*4+r]+=a[k*4+r]*b[c*4+k];return o};
 const look=(e,t)=>{const f=norm(sub(e,t)),r=norm(crs([0,1,0],f)),u=crs(f,r);return {m:new Float32Array([r[0],u[0],f[0],0,r[1],u[1],f[1],0,r[2],u[2],f[2],0,-dot(r,e),-dot(u,e),-dot(f,e),1]),r,u,f:f.map(v=>-v)}};
 const persp=(t,a,n,f)=>new Float32Array([1/(t*a),0,0,0,0,1/t,0,0,0,0,(f+n)/(n-f),-1,0,0,2*f*n/(n-f),0]);
 const ortho=(s,n,f)=>new Float32Array([1/s,0,0,0,0,1/s,0,0,0,0,-2/(f-n),0,0,0,-(f+n)/(f-n),1]);
 const ease=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
 let cached=null;
 function create(canvas,opt={}){
  const gl=canvas.getContext('webgl2',{antialias:true,alpha:false,powerPreference:'low-power',preserveDrawingBuffer:!!opt.keep});
  if(!gl)return null;
  const prog=(v,f)=>{const p=gl.createProgram();for(const [t,s] of [[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]]){const h=gl.createShader(t);gl.shaderSource(h,s);gl.compileShader(h);if(!gl.getShaderParameter(h,gl.COMPILE_STATUS)&&!gl.isContextLost())throw Error(gl.getShaderInfoLog(h));gl.attachShader(p,h)}
   gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS)&&!gl.isContextLost())throw Error(gl.getProgramInfoLog(p));const u={};for(let i=0,n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS)||0;i<n;i++){const k=gl.getActiveUniform(p,i).name;u[k.replace('[0]','')]=gl.getUniformLocation(p,k)}return {p,u}};
  let city,sky,water,shade,mesh,vao,wvao,wn,shT,shF,rT,rF,rD,hT,rw=0,rh=0,lost=false;const SH=opt.shadow||2048;
  function setup(){
   city=prog(VS,FS);sky=prog(QV,SF);water=prog(WV,WF);shade=prog(`#version 300 es
 layout(location=0)in vec3 p;uniform mat4 uVP;void main(){gl_Position=uVP*vec4(p,1.);}`,`#version 300 es
 precision mediump float;void main(){}`);
   cached=cached||(()=>{const m=build();return {m,h:heights(m)}})();mesh=cached.m;const hf=cached.h;
   vao=gl.createVertexArray();gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,mesh.data,gl.STATIC_DRAW);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.index,gl.STATIC_DRAW);
   [[3,gl.FLOAT,false,0],[3,gl.BYTE,true,12],[4,gl.UNSIGNED_BYTE,true,16],[2,gl.FLOAT,false,20],[2,gl.UNSIGNED_BYTE,false,28]].forEach(([n,t,z,o],i)=>{gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,t,z,32,o)});
   const w=[];for(let x=-200;x<200;x+=4){const a=riverZ(x),b=riverZ(x+4),h=HALF+.1;w.push(x,WATER,a-h,x+4,WATER,b-h,x+4,WATER,b+h,x,WATER,a-h,x+4,WATER,b+h,x,WATER,a+h)}wn=w.length/3;
   wvao=gl.createVertexArray();gl.bindVertexArray(wvao);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(w),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);gl.bindVertexArray(null);
   const tex=(fn,flt=gl.LINEAR)=>{const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);fn();for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,flt);for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);return t};
   shT=tex(()=>gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,SH,SH,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null));gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);
   shF=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,shF);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,shT,0);gl.drawBuffers([gl.NONE]);
   gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);hT=tex(()=>gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,hf.N,hf.N,0,gl.RED,gl.UNSIGNED_BYTE,hf.data));
   rT=tex(()=>gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,4,4,0,gl.RGBA,gl.UNSIGNED_BYTE,null));rD=gl.createRenderbuffer();rF=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,rF);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,rT,0);gl.bindRenderbuffer(gl.RENDERBUFFER,rD);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,rD);gl.bindFramebuffer(gl.FRAMEBUFFER,null);rw=0;shadowFor='';
   gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
  }
  let shadowFor='',SM=null;
  const paint=new Float32Array(SPOTS.length).fill(0),anim=new Map();
  let light={...MOODS.gold},from=null,moodT=1,to=MOODS.gold;
  const wide=()=>Math.max(1,Math.min(1.5,1.62/(canvas.width/Math.max(1,canvas.height))));
  const cam={t:[HOME.at[0],HOME.view[0],HOME.at[1]],d:HOME.view[1],y:HOME.view[2],p:HOME.view[3]};let fly=null,vp=null,time=0;
  const eye=()=>{const c=Math.cos(cam.p),d=cam.d;return [cam.t[0]+Math.sin(cam.y)*c*d,cam.t[1]+Math.sin(cam.p)*d,cam.t[2]+Math.cos(cam.y)*c*d]};
  function shadow(){const L=norm(light.sun),k=L.map(v=>v.toFixed(3)).join();if(k===shadowFor)return;shadowFor=k;const c=[0,2,11],v=look([c[0]+L[0]*90,c[1]+L[1]*90,c[2]+L[2]*90],c);SM=mul(ortho(46,20,170),v.m);
   gl.bindFramebuffer(gl.FRAMEBUFFER,shF);gl.viewport(0,0,SH,SH);gl.clear(gl.DEPTH_BUFFER_BIT);gl.useProgram(shade.p);gl.uniformMatrix4fv(shade.u.uVP,false,SM);gl.bindVertexArray(vao);gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1.2,2);gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_INT,0);gl.disable(gl.POLYGON_OFFSET_FILL)}
  function common(s,e){gl.useProgram(s.p);const u=s.u,l=light;gl.uniform3fv(u.uEye,e);gl.uniform3fv(u.uSun,l.sun);gl.uniform3fv(u.uSunC,l.sunC);gl.uniform3fv(u.uSky,l.sky);gl.uniform3fv(u.uGnd,l.gnd);gl.uniform3fv(u.uHaze,l.haze);gl.uniform3fv(u.uTop,l.top);gl.uniform3fv(u.uLow,l.low);gl.uniform1f(u.uNight,l.night);gl.uniform1f(u.uTime,time)}
  function world(m,e,clip,v,tan,asp,flip){
   gl.disable(gl.DEPTH_TEST);common(sky,e);const sc=(a,k)=>a.map(x=>x*k),y=a=>flip?[a[0],-a[1],a[2]]:a;gl.uniform3fv(sky.u.uR,y(sc(v.r,tan*asp)));gl.uniform3fv(sky.u.uU,y(sc(v.u,tan)));gl.uniform3fv(sky.u.uF,y(v.f));gl.bindVertexArray(wvao);gl.drawArrays(gl.TRIANGLES,0,3);gl.enable(gl.DEPTH_TEST);
   common(city,e);const u=city.u;gl.uniformMatrix4fv(u.uVP,false,m);gl.uniformMatrix4fv(u.uSM,false,SM);gl.uniform1f(u.uClip,clip);const P=new Float32Array(SPOTS.length*4);SPOTS.forEach((s,i)=>P.set([s.at[0],s.at[1],paint[i],s.reach],i*4));gl.uniform4fv(u.uPl,P);
   gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,shT);gl.uniform1i(u.uSh,0);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,hT);gl.uniform1i(u.uH,1);gl.bindVertexArray(vao);gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_INT,0)}
  function draw(){
   if(lost||!canvas.width)return;
   shadow();const W=canvas.width,H=canvas.height,asp=W/H,tan=Math.tan(.31)*(asp<1.62?wide()*.92:1),e=eye(),v=look(e,cam.t),P=persp(tan,asp,1,420);vp=mul(P,v.m);
   const a=Math.max(2,W>>1),b=Math.max(2,H>>1);if(a!==rw||b!==rh){rw=a;rh=b;gl.bindTexture(gl.TEXTURE_2D,rT);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,a,b,0,gl.RGBA,gl.UNSIGNED_BYTE,null);gl.bindRenderbuffer(gl.RENDERBUFFER,rD);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,a,b)}
   const mir=new Float32Array([1,0,0,0,0,-1,0,0,0,0,1,0,0,2*WATER,0,1]);
   gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,null);
   gl.bindFramebuffer(gl.FRAMEBUFFER,rF);gl.viewport(0,0,rw,rh);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);world(mul(vp,mir),[e[0],2*WATER-e[1],e[2]],WATER,v,tan,asp,true);
   gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,W,H);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);world(vp,e,-99,v,tan,asp,false);
   common(water,e);gl.uniformMatrix4fv(water.u.uVP,false,vp);gl.uniformMatrix4fv(water.u.uSM,false,SM);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,shT);gl.uniform1i(water.u.uSh,0);gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,rT);gl.uniform1i(water.u.uR,2);gl.bindVertexArray(wvao);gl.drawArrays(gl.TRIANGLES,0,wn);
  }
  const mix=(a,b,t)=>Array.isArray(a)?a.map((v,i)=>v+(b[i]-v)*t):a+(b-a)*t;
  // Moves every animation on by dt seconds. Returns true while anything is still moving.
  function step(dt){
   time+=dt;let busy=false;
   if(moodT<1){moodT=Math.min(1,moodT+dt/1.6);for(const k in to)light[k]=mix(from[k],to[k],ease(moodT));busy=true}
   for(const [i,s] of anim){s.w-=dt;if(s.w>0){busy=true;continue}paint[i]=Math.min(1,paint[i]+dt/s.d);busy=true;if(paint[i]>=1){anim.delete(i);s.done?.()}}
   if(fly){fly.t=Math.min(1,fly.t+dt/fly.d);const t=ease(fly.t),arc=Math.sin(Math.PI*t)*fly.lift;cam.t=mix(fly.a.t,fly.b.t,t);cam.d=mix(fly.a.d,fly.b.d,t)+arc;cam.y=mix(fly.a.y,fly.b.y,t);cam.p=mix(fly.a.p,fly.b.p,t);if(fly.t>=1)fly=null;busy=true}
   return busy;
  }
  const clamp=()=>{cam.p=Math.min(1.25,Math.max(.13,cam.p));cam.d=Math.min(74,Math.max(9,cam.d));const x=cam.t[0]/38,z=(cam.t[2]-10)/34,l=Math.hypot(x,z);if(l>1){cam.t[0]/=l;cam.t[2]=10+(cam.t[2]-10)/l}};
  const goal=k=>{const s=k?SPOTS.find(s=>s.key===k):HOME,[y,d,a,p]=s.view;return {t:[s.at[0],y,s.at[1]],d:d*(k?1:1),y:a,p}};
  function goTo(k,seconds=2.2){const b=goal(k);if(!k&&canvas.width<canvas.height*1.15){b.t[1]=2.6;b.d=50;b.p=.29}b.y+=Math.round((cam.y-b.y)/TAU)*TAU;if(!seconds){Object.assign(cam,b);fly=null;return}const gap=Math.hypot(b.t[0]-cam.t[0],b.t[2]-cam.t[2]);fly={a:{t:cam.t.slice(),d:cam.d,y:cam.y,p:cam.p},b,t:0,d:seconds,lift:Math.min(12,gap*.28)}}
  setup();
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true});
  canvas.addEventListener('webglcontextrestored',()=>{lost=false;setup();draw()});
  return {
   cam,draw,step,goTo,goal,paint,
   orbit(dx,dy){fly=null;cam.y-=dx;cam.p+=dy;clamp()},
   pan(dx,dy){fly=null;const s=cam.d*.0016;cam.t[0]-=(Math.cos(cam.y)*dx+Math.sin(cam.y)*dy)*s;cam.t[2]-=(-Math.sin(cam.y)*dx+Math.cos(cam.y)*dy)*s;clamp()},
   zoom(k){fly=null;cam.d*=k;clamp()},
   drift(a){if(!fly)cam.y+=a},
   flying:()=>!!fly,busy:()=>!!fly||moodT<1||anim.size>0,
   setPaint(i,v){anim.delete(i);paint[i]=v},
   reveal(i,wait=0,done){paint[i]=0;anim.set(i,{w:wait,d:3.4,done})},
   mood(k,now){to=MOODS[k]||MOODS.gold;if(now){light={...to};moodT=1}else{from={...light};moodT=0}},
   project(i){const s=SPOTS[i],p=[s.at[0],s.top,s.at[1]];if(!vp)return null;const w=vp[3]*p[0]+vp[7]*p[1]+vp[11]*p[2]+vp[15];if(w<=0)return null;return {x:(vp[0]*p[0]+vp[4]*p[1]+vp[8]*p[2]+vp[12])/w*.5+.5,y:.5-(vp[1]*p[0]+vp[5]*p[1]+vp[9]*p[2]+vp[13])/w*.5,z:w}},
   size(w,h){if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;return true}return false},
   stats:()=>({verts:mesh.verts,tris:mesh.count/3}),lost:()=>lost
  };
 }
 globalThis.FlorenceScene={create,SPOTS,MOODS:Object.keys(MOODS)};
})();
