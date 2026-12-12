(() => {
'use strict';
const $=name=>document.getElementById('j-'+name), canvas=$('map'), c=canvas.getContext('2d',{alpha:false});
const art=new Image(), figures=new Image(), paper=document.createElement('canvas');
art.src='@plate'; figures.src='@units';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),mix=(a,b,t)=>a+(b-a)*t;
const smooth=t=>t*t*(3-2*t), lerp=(a,b,d)=>({x:mix(a.x,b.x,d),y:mix(a.y,b.y,d),z:mix(a.z,b.z,d)});
const view={x:420,y:455,z:.5}, pointers=new Map();
let W,H,dpr,scales,cam,trip,terrainReady=false,frame=0,loading=false;
let clean=false;
let cities=[],hits=[],fogOwners={},order=null,inspecting=null,armed=false,moved=false,lastPos=null,glide=null;
const palette={liubiao:'#457f79',sunjian:'#ad5840',liuyan:'#75739e',yuanshu:'#c6a05d',dongzhuo:'#875045',caocao:'#506889',taoqian:'#608593',liubei:'#588951',zhanglu:'#9f8655'};
const color=f=>palette[f]||'#7f7867';
const label=f=>({sunjian:'孙坚',taoqian:'陶谦',liubiao:'刘表',liuyan:'刘焉',yuanshu:'袁术'})[f]||getFactionDef(f)?.name||'未探明';
const captain=()=>G.units.find(u=>u.fac===G.playerFac && u.id==='u6')||G.units.find(u=>u.fac===G.playerFac);
const point=p=>hexToPixel(p.col,p.row);
const cityAt=(q,r)=>cities.find(o=>o.q===q&&o.r===r);
const family='"KaiTi","STKaiti","SimSun",serif';
const scaleAt=z=>{
 const i=z<.5?0:z<1?1:2,k=z<1?(z*2-i):z-1;
 return {x:mix(scales[i].x,scales[i+1].x,k),y:mix(scales[i].y,scales[i+1].y,k)};
};
const bound=v=>{
 const s=scaleAt(v.z),dx=Math.min(222,W/s.x/2),dy=Math.min(169,H/s.y/2);
 return {x:clamp(v.x,164+dx,608-dx),y:clamp(v.y,268+dy,606-dy),z:v.z};
};
const screen=(p,v=view,s=scaleAt(v.z))=>({x:W/2+(p.x-v.x)*s.x,y:H/2+(p.y-v.y)*s.y});
const world=(x,y,v=view,s=scaleAt(v.z))=>({x:v.x+(x-W/2)/s.x,y:v.y+(y-H/2)/s.y});
function resize(){
 W=canvas.clientWidth; H=canvas.clientHeight; dpr=Math.min(devicePixelRatio||1,2);
 canvas.width=Math.round(W*dpr); canvas.height=Math.round(H*dpr);
 const fx=Math.max(W/444,Math.min(W/242,H/338)),fy=Math.min(H/338,fx*1.33);
 const mid=Math.max(fx*1.39,fy*1.39,Math.min(W/175,H/146,5.9),Math.min(W/100,H/149,4.8));
 const near=Math.max(mid*1.18,Math.min(8,Math.max(6.3,mid*1.42)));
 const regional=Math.min(mid*.89,H/287,W/231);
 scales=[{x:fx,y:fy},{x:Math.max(fx*(W>H?1.115:1.025),regional),y:Math.max(fy,regional)},{x:mid,y:mid},{x:near,y:near}];trip=null;
 Object.assign(view,bound(view)); invalidate();
}
function invalidate(){if(!frame&&terrainReady)frame=requestAnimationFrame(draw)}
function fly(v,ms=450){
 trip={from:{...view},to:bound(v),time:performance.now(),ms:matchMedia('(prefers-reduced-motion:reduce)').matches?1:ms};
 invalidate();
}
function stop(){trip=null}
function zoom(z,x=W/2,y=H/2,ms=240){
 z=clamp(z,0,2);
 const a=world(x,y),s=scaleAt(z);
 fly({x:a.x-(x-W/2)/s.x,y:a.y-(y-H/2)/s.y,z},ms);
}
function jump(i){
 const u=captain();
 if(i===0)fly({x:419,y:437,z:0},550);
 else if(i===1)fly({x:420,y:455,z:.5});
 else fly({...((u&&view.z<1.2&&!moved)?hexToPixel(u.hq,u.hr):view),z:2});
}
function politics(){
 // Geometry uses the same city reach and remembered ownership as the live game.
 const {domains,edges}=JING_FROM_TERRITORY(_buildTerritoryMap());
 fogOwners=Object.fromEntries(CITIES_DEF.map(o=>[o.id,_overlayKnownFac(o.id,G.cities[o.id]?.fac)]));
 const k=5;paper.width=444*k;paper.height=338*k;
 const b=paper.getContext('2d');
 b.filter='grayscale(88%) contrast(77%) brightness(110%)';
 b.drawImage(art,0,0,paper.width,paper.height);b.filter='none';
 b.setTransform(k,0,0,k,-164*k,-268*k);
 b.fillStyle='#dbc8a1';b.globalAlpha=.21;b.fillRect(164,268,444,338);
 const groups=new Map();
 for(const {id,d} of domains){
   const f=fogOwners[id];if(!f)continue;
   if(!groups.has(f))groups.set(f,new Path2D());
   groups.get(f).addPath(new Path2D(d));
 }
 for(const [f,path] of groups){
   b.fillStyle=color(f);b.globalAlpha=.76;b.fill(path);

 }
 b.globalAlpha=.39;b.globalCompositeOperation='overlay';b.drawImage(art,164,268,444,338);
 b.globalCompositeOperation='source-over';b.globalAlpha=1;
 const border=new Path2D();
 for(const {a,b,d} of edges)if(fogOwners[a]!==fogOwners[b])border.addPath(new Path2D(d));
 b.lineJoin='round';b.lineCap='round';b.lineWidth=1.22;b.strokeStyle='#32271dbb';b.stroke(border);
 b.lineWidth=.52;b.strokeStyle='#eed7a1';b.stroke(border);
}
function title(text,x,y,size,fill='#fff0c8',outline='#251e15',thick=3){
 c.font='bold '+size+'px '+family;c.textAlign='center';c.textBaseline='middle';c.lineJoin='round';
 c.strokeStyle=outline;c.lineWidth=thick;if(thick)c.strokeText(text,x,y);
 c.fillStyle=fill;c.fillText(text,x,y);
}
function clans(alpha){
 if(alpha<=0)return;
 c.save();c.globalAlpha=alpha;
 const used=new Set();
 for(const [key,x,y] of [['xiangyang',404,391],['changsha',462,517],['bazhong',274,425],['xinye',447,316]]){
   const f=fogOwners[key];if(!f||used.has(f))continue;
   used.add(f);
   const p=screen({x,y}),size=clamp(cam.x*12,22,42);
   c.shadowColor='#24150888';c.shadowBlur=6;c.shadowOffsetY=2;
   if(p.x<22||p.x>W-22)continue;
   title([...label(f)].join('  '),p.x,p.y,size,'#fff0cc','#322413a8',2.4);
 }
 c.restore();
}
function diamond(x,y,r,fill,stroke){
 c.beginPath();c.moveTo(x,y-r);c.lineTo(x+r,y);c.lineTo(x,y+r);c.lineTo(x-r,y);c.closePath();
 c.fillStyle=fill;c.fill();c.strokeStyle=stroke;c.lineWidth=1.25;c.stroke();
}
function drawCity(o,a){
 const {x,y}=screen(o),core=STATE_CITIES.jing.includes(o.id);
 if(x<-50||y<-50||x>W+50||y>H+50)return;
 const tiny=W<650, f=fogOwners[o.id], selected=order?.id===o.id||inspecting?.id===o.id;
 const above=o.id!=='hefei'&&o.id!=='chengdu';
 const size=(core?(tiny?16:19):(tiny?13:16))-(a>.6?2:0);
 const offset=above?-1:1,cy=y+offset*mix(clamp(cam.y*5.7+13,26,58),19,a);
 const dx=o.id==='shouchun'?-15:o.id==='hefei'?8:0;
 if(!core&&(cy<13||cy>H-14||x<16||x>W-16))return;
 if(!core&&((x>W-(W<720?215:405)&&cy<(W<720?82:105))||(x<(W<720?160:280)&&cy<(W<720?82:108))||(!f&&W<900)))return;
 const cx=x+dx,half=size*1.67;
 c.save();
 if(a>.02){
  c.globalAlpha=a;diamond(x,y,core?6:4.5,'#30261c','#f6e4b7');diamond(x,y,2.4,'#f9daa1','#281c12');
 }
 c.globalAlpha=core?1:.87;
 if(a<.99){
  const ribbon=c.createLinearGradient(cx-half-9,0,cx+half+9,0);
  for(const [v,col] of [[0,'#0d100e00'],[.19,'#141816d0'],[.81,'#141816d0'],[1,'#0d100e00']])ribbon.addColorStop(v,col);
  c.globalAlpha*=(1-a);c.fillStyle=ribbon;c.fillRect(cx-half-9,cy-size*.73,2*half+18,size*1.46);
  c.fillStyle=selected?'#ffe5a4':'#e0ca9277';c.fillRect(cx-half*.77,cy+size*.73,half*1.54,1);
  diamond(cx-size*1.18,cy,4.6,color(f),'#eed295');
 }
 c.globalAlpha=core||selected?1:.92;
 title(o.name,cx+(1-a)*3,cy+.5,size,selected?'#ffda83':core?'#fff3d4':'#e5dcc6','#191a13df',a>.5?3.4:2.1);
 c.restore();
 hits.push({type:'city',o,x:cx,y:cy,rx:half+3,ry:16},{type:'city',o,x,y,rx:Math.max(15,cam.x*5),ry:Math.max(13,cam.y*3.7)});
}
function route(u,p){
 const steps=order?.steps||u.hexPath||[];
 if(!steps.length)return;
 const pts=[screen(p),...steps.map(h=>screen(point(h)))],last=pts.at(-1);
 const path=new Path2D();path.moveTo(pts[0].x,pts[0].y);
 for(let i=1;i<pts.length-1;i++){
   const m=pts[i],n=pts[i+1];path.quadraticCurveTo(m.x,m.y,(m.x+n.x)/2,(m.y+n.y)/2);
 }
 path.lineTo(last.x,last.y);
 c.save();c.lineCap='round';c.lineJoin='round';
 for(const [width,col] of [[6,'#26190d72'],[3.3,'#925725'],[2,order?'#ffe4a0':'#ffecc1']]){
   c.lineWidth=width;c.strokeStyle=col;c.stroke(path);
 }
 c.setLineDash([1,13]);c.lineWidth=3;c.strokeStyle='#fff4c6';c.stroke(path);
 diamond(last.x,last.y,8,'#9c3f26','#ffe7a2');diamond(last.x,last.y,3,'#ffdf9c','#743123');
 c.restore();
}
function flag(u,p,alpha,own){
 const home=cityAt(u.hq,u.hr),pt=screen(p),size=W<620?.84:1;
 if(pt.x<-100||pt.x>W+100||pt.y<-20||pt.y>H+100)return;
 const x=pt.x+(pt.x<70||home?.id==='xiangyang'&&pt.x<W-107?1:-1)*(home?clamp(cam.x*11.8,W<620?43:57,88):0),y=pt.y+(home?16:1);
 c.save();c.translate(x,y);c.scale(size,size);
 if(own&&armed){
   c.beginPath();c.ellipse(0,2,31,11,0,0,7);c.fillStyle='#f7ce7628';c.fill();
   c.strokeStyle='#ffda8b';c.lineWidth=1.6;c.stroke();
 }
 if(alpha<1){
  c.globalAlpha=1-alpha;
  for(const [dx,dy,d] of [[-20,-6,23],[-9,-4,25],[4,-3,24],[-17,4,25],[-3,6,26],[10,8,25]]){
    c.fillStyle='#1e130a80';c.beginPath();c.ellipse(dx,dy,7,2,0,0,7);c.fill();
    c.drawImage(figures,0,96,72,96,dx-d*.375,dy-d,d*.75,d);
  }
 }
 c.globalAlpha=1;c.translate(3,-4);c.scale(1-alpha*.17,1-alpha*.17);
 c.shadowColor='#150e09b3';c.shadowBlur=4;c.shadowOffsetY=2;
 c.fillStyle='#422816';c.fillRect(-2,-58,4,57);c.fillStyle='#e1bd77';c.fillRect(-1,-58,1.3,57);
 diamond(0,-59,3,'#edcc87','#603718');
 const cloth=new Path2D('M1 -54 C11 -59 20 -49 33 -54 L29 -39 L34 -23 C21 -18 15 -29 1 -23Z');
 const grad=c.createLinearGradient(0,0,32,0);grad.addColorStop(0,'#182c2b');grad.addColorStop(.32,color(u.fac));grad.addColorStop(1,own?'#153a38':'#532821');
 c.fillStyle=grad;c.fill(cloth);c.lineWidth=1.5;c.strokeStyle='#e1b76e';c.stroke(cloth);c.shadowBlur=0;
 title(own?u.squads[0].genName[0]:label(u.fac)[0],16,-38,20,'#ffebc4','#211e17',1.25);
 c.restore();
 hits.push({type:'flag',o:u,x:x+12,y:y-36*size,rx:22,ry:30},{type:'flag',o:u,x,y:y-6,rx:22,ry:17});
}
function draw(t){
 frame=0;
 if(trip){
   const k=clamp((t-trip.time)/trip.ms,0,1);
   Object.assign(view,bound(lerp(trip.from,trip.to,1-(1-k)**3)));
   if(k>=1)trip=null;
 }
 cam=scaleAt(view.z);hits=[];
 const origin=screen({x:164,y:268}),a=clean?0:1-smooth(clamp((view.z-.07)/.37,0,1));
 c.setTransform(dpr,0,0,dpr,0,0);c.fillStyle='#292820';c.fillRect(0,0,W,H);
 c.imageSmoothingQuality='medium';
 if(a<1)c.drawImage(art,origin.x,origin.y,444*cam.x,338*cam.y);
 if(a>0){c.globalAlpha=a;c.drawImage(paper,origin.x,origin.y,444*cam.x,338*cam.y);c.globalAlpha=1}
 if(clean){if(trip)invalidate();return}
 clans(a);
 const u=captain();
 if(u){
  const p=hexToPixel(u.hq,u.hr);
  if(lastPos&&(p.x!==lastPos.x||p.y!==lastPos.y))glide={from:lastPos,to:p,start:t};
  lastPos=p;
  let pin=p;
  if(glide){
    const k=clamp((t-glide.start)/170,0,1);
    pin={x:mix(glide.from.x,p.x,k),y:mix(glide.from.y,p.y,k)};
    if(k===1)glide=null;
  }
  route(u,pin);
  for(const v of G.units){
   if(v===u||!getUnitTroops(v))continue;
   const known=v.fac===G.playerFac||canSeeFactionData(G.playerFac,v.fac);
   if(!known&&(v.status==='ambush'||G.fog?.[G.playerFac]?.[hkey(v.hq,v.hr)]!==FOG_VISIBLE))continue;
   const pos=hexToPixel(v.hq,v.hr);
   if(pos.x>=164&&pos.x<608&&pos.y>=268&&pos.y<606)flag(v,pos,a,v.fac===G.playerFac);
  }
  flag(u,pin,a,true);
 }
 for(const o of cities)drawCity(o,a);
 document.querySelectorAll('#jz [data-view]').forEach((b,i)=>{
  const on=i===(a>.5?0:view.z>1.54?2:1);
  if(b.ariaPressed!==String(on))b.setAttribute('aria-pressed',on);
 });
 $('plus').disabled=view.z>=1.999;$('minus').disabled=view.z<=.001;
 const helper=a>.5?'已知势力　·　点城拉近':armed?'点选目的地　·　右键取消':order?'确认军令后按旬行军':'拖动平移　·　滚轮缩放　·　点旗调兵';
 if($('guide').textContent!==helper)$('guide').textContent=helper;
 if(trip||glide||loading||_marchAnimating)invalidate();
}
let timer;
function toast(text){
 clearTimeout(timer);$('msg').hidden=false;$('msg').textContent=text;
 timer=setTimeout(()=>$('msg').hidden=true,2450);
}
function clear(){
 inspecting=null;armed=false;order=null;ui();
}
function ui(){
 const u=captain(),busy=loading||_marchAnimating;
 const ap=u?(u._apRemaining??calcUnitAP(u)):0;
 $('era').textContent=G.turn<=36?'初平元年':'公元 '+(190+Math.floor((G.turn-1)/36))+' 年';
 $('time').textContent='刘表  ·  第 '+G.turn+' 旬';
 $('turn').disabled=!!busy||!!order;
 $('send').hidden=!order;$('send').disabled=!!busy;
 $('clear').hidden=!order&&!inspecting&&!armed;
 $('focus').disabled=!u;
 const home=u&&cityAt(u.hq,u.hr);
 const dest=u?.movePath?.at(-1);
 const name=u?.squads[0]?.genName||'刘表';
 let lead=name+'军',detail='';
 if(!u)detail='无可调动部队';
 else if(inspecting){
   lead=inspecting.name+'　'+label(fogOwners[inspecting.id]);
   detail=fogOwners[inspecting.id]===G.playerFac?'点军旗选择出发部队':'已知城属　·　仅供查看';
 }else if(order){
   lead=name+' → '+order.name;
   detail=order.steps.length+' 格　·　可用 '+ap+' AP';
 }else{
   lead+='　'+(busy?'行军中':armed?'选择目的地':u.hexPath?.length?'往'+(G.cities[dest]?.name||'指定地点'):home?.name||'野外');
   detail=getUnitTroops(u).toLocaleString('zh-CN')+' 人　·　'+ap+' / '+calcUnitAP(u)+' AP'+(u.hexPath?.length?'　余 '+u.hexPath.length+' 格':'');
 }
 $('lead').textContent=lead;$('detail').textContent=detail;invalidate();
}
function select(x,y){
 if(clean||loading||_marchAnimating)return;
 const hit=hits.find(h=>Math.abs(h.x-x)<=h.rx&&Math.abs(h.y-y)<=h.ry);
 const u=captain();
 if(hit?.type==='flag'){
   if(hit.o!==u){toast(label(hit.o.fac)+'军');return}
   clear();armed=true;ui();toast('选择城池或地面，预览行军路线');return;
 }
 const city=hit?.o;
 if(view.z<.26&&city){fly({x:city.x,y:city.y,z:1});moved=true;return}
 if(!city&&!armed){clear();return}
 const w=world(x,y),h=city?{col:city.q,row:city.r}:pixelToHex(w.x,w.y);
 const q=h.col,r=h.row,p=point(h);
 if(p.x<164||p.x>607||p.y<268||p.y>606)return;
 const target=city||cityAt(q,r);
 if(!u||(target&&fogOwners[target.id]!==G.playerFac)){
  clear();if(target){inspecting=target;ui()}return;
 }
 if(u.hq===q&&u.hr===r){clear();armed=true;ui();toast('已在此处，请选择目的地');return}
 if((u._apRemaining??calcUnitAP(u))<=0){toast('本旬行动力已用尽，请推进一旬');return}
 const path=hexAstar(u.hq,u.hr,q,r,getMainTroopType(u),u.fac);
 if(!path?.path.length){toast('此处无法通行');return}
 if(path.path.some(step=>{const pos=point(step);return pos.x<164||pos.x>607||pos.y<268||pos.y>606})){
   toast('此路线超出荆州图幅');return;
 }
 inspecting=null;armed=false;
 order={q,r,id:target?.id,name:target?.name||'野外',steps:path.path.slice(1)};ui();
}
async function play(isOrder){
 if(loading||_marchAnimating||isOrder!==!!order)return;
 loading=true;ui();
 try{
  if(isOrder){
    const {q,r,id}=order;order=null;
    const ok=issueUnitMove(captain(),q,r,id||null,false);
    if(ok===false)toast('当前无法行军');
  }else await nextTurn();
  while(_marchAnimating||document.getElementById('btnTurn').disabled)await new Promise(r=>setTimeout(r,60));
 }finally{
   loading=false;politics();clear();
   const u=captain();if(u&&view.z>.47){
    const p=hexToPixel(u.hq,u.hr),s=screen(p);
    if(s.x<55||s.x>W-55||s.y<90||s.y>H-105)fly({...p,z:view.z});
   }
 }
}
let gesture;
function begin(){
 const [p,q]=[...pointers.values()];if(!p)return;
 const x=q?(p.x+q.x)/2:p.x,y=q?(p.y+q.y)/2:p.y;
 gesture={x,y,start:world(x,y),z:view.z,dist:q?Math.hypot(p.x-q.x,p.y-q.y):0,drag:!!q};
}
canvas.onpointerdown=e=>{
 if(e.button!==0)return;
 stop();canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});begin();
};
canvas.onpointermove=e=>{
 if(!pointers.has(e.pointerId))return;
 pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
 const [p,q]=[...pointers.values()],x=q?(p.x+q.x)/2:p.x,y=q?(p.y+q.y)/2:p.y;
 const g=gesture;
 if(!g.drag&&Math.hypot(x-g.x,y-g.y)<4)return;
 moved=g.drag=true;
 const z=q?clamp(g.z+Math.log(Math.max(1,Math.hypot(p.x-q.x,p.y-q.y))/Math.max(1,g.dist))*1.8,0,2):g.z;
 const s=scaleAt(z);
 Object.assign(view,bound({x:g.start.x-(x-W/2)/s.x,y:g.start.y-(y-H/2)/s.y,z}));invalidate();
};
canvas.onpointerup=canvas.onpointercancel=e=>{
 if(!pointers.delete(e.pointerId))return;
 if(!gesture.drag&&e.type==='pointerup')select(e.clientX,e.clientY);
 if(pointers.size){begin();gesture.drag=true}
};
canvas.oncontextmenu=e=>{e.preventDefault();clear()};
canvas.addEventListener('wheel',e=>{
 e.preventDefault();moved=true;
 const d=e.deltaY*(e.deltaMode?18:1);
 zoom((trip?.to.z??view.z)-clamp(d/(e.ctrlKey?85:425),-.38,.38),e.clientX,e.clientY,185);
},{passive:false});
document.querySelectorAll('#jz [data-view]').forEach((b,i)=>b.onclick=()=>jump(i));
$('home').onclick=()=>{moved=false;fly({x:426,y:398,z:1})};
$('focus').onclick=()=>{const u=captain();if(u)fly({...hexToPixel(u.hq,u.hr),z:Math.max(1,view.z)})};
$('eye').onclick=()=>{
 clean=!clean;document.getElementById('jz').classList.toggle('j-clean',clean);
 $('eye').setAttribute('aria-pressed',String(clean));$('eye').title=clean?'恢复标记':'只看山川底图';
 $('msg').hidden=true;invalidate();
};
$('clear').onclick=clear;
$('send').onclick=()=>play(true);
$('turn').onclick=()=>play(false);
$('plus').onclick=()=>zoom((trip?.to.z??view.z)+.5);
$('minus').onclick=()=>zoom((trip?.to.z??view.z)-.5);
document.body.removeAttribute('onkeydown');
window.addEventListener('keydown',e=>{
 if(e.ctrlKey||e.metaKey||document.getElementById('eventModal')?.offsetHeight)return;
 if(e.key==='Escape'){if(clean)$('eye').click();else clear()}
 if(e.key.toLowerCase()==='h')$('eye').click();
 if(e.key==='+'||e.key==='=')$('plus').click();
 if(e.key==='-')$('minus').click();
 if(e.key==='0')$('home').click();
});
window.addEventListener('load',async()=>{
 try{
  startAs('liubiao','190');closeTutorial();document.getElementById('titleScreen')?.remove();
  await Promise.all([art.decode(),figures.decode()]);
  cities=CITIES_DEF.map(o=>({...o,...hexToPixel(o.q,o.r)})).filter(o=>o.x>164&&o.x<608&&o.y>268&&o.y<606);
  politics();resize();terrainReady=true;$('msg').hidden=true;ui();
  window.addEventListener('resize',resize);
  document.getElementById('jz').dataset.ready='true';
 }catch(e){$('msg').textContent='无法展开地图，请重新打开文件';console.error(e)}
},{once:true});
})();