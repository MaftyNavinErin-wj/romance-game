const root=pointGlobalQ(cfg.x,cfg.y);
const origin=[root[0]-478,root[1]-385],point=(q,r)=>[478+(q-cfg.x)*dx,385+(r-cfg.y-((q&1)?0:.5))*dy];
const cells=new Map(cfg.grid.map(t=>[key(t.q,t.r),t]));
const cell=(q,r)=>cells.get(key(q,r));
const cellXY=(x,y)=>{const q=Math.round(cfg.x+(x-478)/dx),r=Math.round(cfg.y+(y-385)/dy+((q&1)?0:.5));return cell(q,r)};
const towns=Object.entries(cfg.towns).map(([id,[size,angle]])=>{const t=cityP(id),[u,v]=point(t.q,t.r);return {...t,size,angle,u,v}});
const rivers=cfg.flows.map(line=>line.map(([q,r,width,x=0,y=0])=>{const [u,v]=point(q,r);return [u+x,v+y,width]}));
const bridges=[],lanes=[],hamlets=[],seen=new Set();
for(const road of cfg.roads){
 let current=[];
 const flush=()=>{if(current.length>1)lanes.push(current);current=[]};
 for(let i=1;i<road.length;i++){
  const a=road[i-1],b=road[i],k=[String(a),String(b)].sort().join('/');
  if(seen.has(k)){flush();continue}seen.add(k);
  const [x,y]=point(...a),[u,v]=point(...b);
  if(Math.hypot(x-u,y-v)>148){flush();continue}
  if(!current.length)current.push([x,y]);
  const d=(noise(x/24,y/16)-.5)*.182,px=(x+u)/2+d*(v-y),py=(y+v)/2-d*(u-x);
  current.push([px,py],[u,v]);if(rnd()>.45&&Math.abs(px-530)<1035&&Math.abs(py-540)<785)hamlets.push([px+12,py+13,4+Math.floor(rnd()*6)])
 }
 flush()
}
lanes.sort((a,b)=>b.length-a.length);
for(const t of towns)for(const side of [-1,1])hamlets.push([t.u+t.size*side*13,t.v+7,6],[t.u+side*33,t.v+t.size*8.8,5]);
function passage(x,y){return towns.some(t=>Math.abs(t.u-x)<t.size*11.8&&Math.abs(t.v-y)<t.size*7.7)}
function townPad(x,y){
 let k=1;for(const t of towns){
 const d=Math.max(Math.abs(x-t.u)/(t.size*12.6+8),Math.abs(y-t.v)/(t.size*8.4+9));
 if(d<2.44)k=Math.min(k,ramp(1,2.44,d))
 }return k
}
const heights=new Map(cfg.grid.map(a=>[key(a.q,a.r),({hill:34,impassable:140,mountain:110,forest:13,river:0,water:0,plain:1,city:0,swamp:0})[a.t]??2]));
function relief(x,y){
 const u=x+54*(noise(x/91,y/63)-.5),v=y+38*(noise(y/66,x/94)-.5);
 let total=0,weight=0;
 const q=Math.round(cfg.x+(u-478)/dx);
 for(let i=q-1;i<=q+1;i++){
 const r=Math.round(cfg.y+(v-385)/dy+((i&1)?0:.5));
 for(let j=r-1;j<=r+1;j++){
 const [a,b]=point(i,j),d=((u-a)/119)**2+((v-b)/84)**2;
 const f=Math.max(0,1-d*.44)**4;
 weight+=f;total+=f*(heights.get(key(i,j))??8)
 }}
 const land=total/(weight||1),n=noise(x/85,y/64),s=noise(x/31,y/24);
 return Math.max(0,land*cfg.rock*(.52+n*.68+s*.26)+n*1.25)
}
// Distance to streams and paths is filtered at landscape scale so banks stay low.
function lowland(masks){
 const smooth=surface(DX,DY),ctx=smooth.getContext('2d');ctx.filter='blur(17px)';ctx.drawImage(masks.c,0,0);
 const f=ctx.getImageData(0,0,DX,DY).data;
 ctx.filter='blur(42px)';ctx.drawImage(masks.c,0,0);const valley=ctx.getImageData(0,0,DX,DY).data;
 return (x,y)=>{
 const i=4*((Math.floor(y)-Y0)*DX+Math.floor(x)-X0);
 const river=1-ramp(3,63,f[i]||0),road=(1-.62*ramp(.1,12,f[i+1]||0))*(1-.72*ramp(.1,6,valley[i+1]||0));
 return river*road;
 }
}
function plantings(mask){
 const sites=[];
 for(let j=0;j<101000;j++){
 const x=-514+rnd()*2180,y=-271+rnd()*1640;
 if(passage(x,y)||townPad(x,y)<.1||mask(x,y)||mask(x,y,1))continue;
 if(cfg.gates.some(([q,r])=>{const [u,v]=point(q,r);return Math.abs(u-x)<31&&Math.abs(v-y)<27}))continue;
 const a=cellXY(x,y),heavy=['forest','mountain','hill','impassable'].includes(a?.t);
 const mass=.52*noise(x/99,y/65)+.32*noise(x/32,y/23)+.16*noise(x/11,y/9);
 if(mass<(heavy?.492:cfg.cover)&&rnd()>.012)continue;
 if(hamlets.some(p=>Math.abs(p[0]-x)<22&&Math.abs(p[1]-y)<16))continue;
 sites.push([x,y,2.4+rnd()*(heavy?4.5:3.25)])
 }
 return sites
}

function crossings(tri,z,mask){
 function local(x,y,ex,ey){
  const length=Math.hypot(ex,ey/pitch)||1,C=ex/length,S=ey/pitch/length;
  return (a,b,c,u,v,h,body,cap)=>{const turn=([r,t,f])=>[x+r*C-t*S,y/pitch+r*S+t*C,f];
   box3((l,m,n,k)=>tri(turn(l),turn(m),turn(n),k),a,b,c,u,v,h,body,cap)}
 }
 // A road may run along a bank. Only bridge a segment that crosses the channel centre.
 const channels=rivers.map(w=>curve(w,15));
 function cutsWater(x,y,u,v){
  for(const run of channels)for(let j=1;j<run.length;j++){
   const [a,b]=run[j-1],[e,f]=run[j];
   const side=(p,q)=>(p-x)*(v-y)-(q-y)*(u-x);
   const cross=(p,q)=>(p-a)*(f-b)-(q-b)*(e-a);
   if(side(a,b)*side(e,f)<=0&&cross(x,y)*cross(u,v)<0)return true;
  }
  return false
 }
 for(const line of lanes){
  const ar=curve(line,32);let k=0;
  while(k<ar.length){
   if(mask(...ar[k])<103){k++;continue}
   const a=k;while(k<ar.length&&mask(...ar[k])>=103)k++;
   if(k-a<4||k-a>59)continue;
   const [x,y]=ar[Math.max(0,a-4)],[u,v]=ar[Math.min(ar.length-1,k+4)];
   const X=(u+x)/2,Y=(v+y)/2,span=Math.hypot(u-x,(v-y)/pitch)/2;
   if(X<-390||X>1510||Y<-185||Y>1235||span<9||span>54||bridges.some(b=>Math.hypot(X-b[0],Y-b[1])<34)||passage(X,Y))continue;
   if(!cutsWater(x,y,u,v))continue;bridges.push([X,Y]);const box=local(X,Y,u-x,v-y);
   for(let j=-span;j<span;j+=2){
    const H=1.95+2.9*(1-(j/span)**2);
    box(j,0,0,1.04,4.1,H,'#66533a',Math.floor((j+span)/2)%2?'#bea782':'#a28b68');
    for(const side of [-1,1]){
     box(j,side*3.85,H+.96,1.1,.22,.45,'#60442e','#d7b785');
     if(Math.round(j+span)%6===0)box(j,side*3.85,0,.44,.42,H+1.8,'#6d4b31','#eac491')
    }
   }
  }
 }
 for(const [q,r,s,t] of cfg.gates){
  const [x,y]=point(q,r),[u,v]=point(s,t),box=local(x,y,u-x,v-y),base=z(x,y);
  for(let sign of [-1,1]){
   for(let j=5;j<42;j+=2){
    const d=Math.hypot(u-x,(v-y)/pitch),ground=z(x-sign*j*(v-y)/pitch/d,y+sign*j*(u-x)*pitch/d);
    box(0,sign*j,ground-9,3.4,1.13,17,'#655849','#a5997d');
    if(j%4===1)box(0,sign*j,ground+7,3.55,.63,2,'#625444','#c3aa82');
   }
   box(0,sign*7,base-8,6,3.5,19,'#745f4d','#d6b88c');
  }
  box(0,0,base+10,6,11,2.5,'#71503c','#b69262');
  for(let j=0;j<2;j++){
   const a=base+12+j*6;
   box(0,0,a,4.8-j,8-j,4.2,'#87543b','#ccaa77');
   for(let k=0;k<5;k++)box(0,0,a+3.7+k*.58,7-j-k*.96,11-j-k*.65,.68,'#484337','#4f5b54');
   box(0,0,a+6.5,.65,9-j,.74,'#665338','#c8af78')
  }
 }
}
