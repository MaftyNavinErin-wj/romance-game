const backup=null;
const $=id=>document.getElementById(id),app=$('app'),ink=$('ink'),c=ink.getContext('2d'),photo=new Image(),sprites=new Image(),baseAngle=Math.asin(pitch);
let mode=3,reference=2,live=true,troops=true,paths=false,compare=false,cut=.46,clean=false,shot=0,selected=-1,clock=5,ready=false,paint,frameId=0,dpr,az=0,el=baseAngle,cx=592,cy=393,w,h,zoom=1,min=1,max=4,anim,last=0,prevLayout=[],lastfps=0,frames=0,rate=0,tilt=0,flat=false;
const shots=[[600,419,1],[478,389,2.92],[550,517,2.65],[1058,269,1.88]];
const center=(x,y,z=0)=>{
 let u=x-cx,v=(y-cy)/pitch;
 return [w/2+(Math.cos(az)*u-Math.sin(az)*v)*zoom,h/2+((Math.sin(az)*u+Math.cos(az)*v)*Math.sin(el)-Math.cos(el)*z)*zoom]
}
function offset(x,y){let u=x/zoom,v=y/zoom/Math.sin(el);return [u*Math.cos(az)+v*Math.sin(az),(-u*Math.sin(az)+v*Math.cos(az))*pitch]}
function move(x,y){const z=offset(x,y);cx+=z[0];cy+=z[1]}
function range(){
 let rx=0,ry=0;for(let x of [-w/2,w/2])for(let y of [-h/2,h/2]){let [a,b]=offset(x,y);rx=Math.max(rx,Math.abs(a));ry=Math.max(ry,Math.abs(b))}
 cx=clamp(cx,Math.min(595,-710+rx),Math.max(595,1906-rx));cy=clamp(cy,Math.min(580,-308+ry),Math.max(580,1495-ry));
 $('lens').textContent=(zoom/min).toFixed(1)+'×';
 $('compass').firstElementChild.style.transform='rotate('+az+'rad)';
 $('minus').disabled=zoom<min+.001;$('plus').disabled=zoom>max-.002
}
function resize(){
 const before=min;w=innerWidth;h=innerHeight;
 dpr=Math.min(devicePixelRatio||1,2,Math.sqrt(3300000/(w*h)));
 for(const el of [ink,$('land')]){el.width=Math.round(w*dpr);el.height=Math.round(h*dpr)}
 c.setTransform(dpr,0,0,dpr,0,0);
 min=Math.max(w/1440,h/900);max=Math.max(3.55,min*3.45);zoom=clamp(zoom/before*min,min,max);
 if(shot>=0)go(shot,false);else{range();draw()}
}
function draw(){if(!frameId&&ready)frameId=requestAnimationFrame(render)}
function glide(a,b,s,e=el,r=az,fast=false){
 const dst=[a,b,clamp(s,min,max),e,r];
 if(fast){[cx,cy,zoom,el,az]=dst;anim=null;range()}
 else anim={dst,from:[cx,cy,zoom,el,az],start:performance.now()};
 draw()
}
function go(i,animate=true){
 shot=i;selected=-1;const [a,b,s]=shots[i];tilt=0;
 glide(a,b,i?Math.max(Math.min(s*min,max),Math.min(s,2.35)):min,baseAngle,0,!animate);ui()
}
function magnify(k,x=w/2,y=h/2){
 const s=clamp((anim?.dst[2]??zoom)*k,min,max),p=offset(x-w/2,y-h/2);
 shot=-1;glide(cx+p[0]*(1-zoom/s),cy+p[1]*(1-zoom/s),s);ui()
}
function state(el,value){el.classList.toggle('on',value);el.setAttribute('aria-pressed',String(value))}
function ui(){
 document.querySelectorAll('[data-mode]').forEach(o=>state(o,+o.dataset.mode===mode||compare&&+o.dataset.mode===reference));
 document.querySelectorAll('[data-shot]').forEach(o=>state(o,+o.dataset.shot===shot));
 for(const [id,v]of Object.entries({paths,compare,troops,tilt:!!tilt}))state($(id),v);
 $('paths').disabled=!troops;$('tilt').disabled=flat;
 $('play').innerHTML='<svg viewBox="0 0 24 24" fill="#f7d595">'+(live?'<path d="M7 5v14M16 5v14" stroke-width="3.8"/>':'<path d="M6 4v16l14-8Z" fill="currentColor"/>')+'</svg>';
 $('swipe').hidden=!compare||clean;$('swipe').style.left=cut*100+'%';$('leftLabel').textContent=reference===1?'B　混合':'C　原版';
 $('status').textContent=flat?'兼容预览 · 固定视角':mode===1?'手绘山河 · 立体城军':mode===2?'初版地貌 · 立体城军':'山川林野 · 实时渲染';
 $('indicator').textContent=selected>=0?tracks[selected].name+'　·　'+(tracks[selected].horse?'骑兵':'步兵')+'　/　示意行军':compare?'拖动分界线　·　点 B / C 更换左侧':w<680?'双指缩放　·　点军旗看路线':mode&&!flat?'滚轮缩放　·　右键拖动看侧面　·　点旗选军':'滚轮缩放　·　拖动地图　·　点旗选军';
 app.classList.toggle('clean',clean);draw()
}
function switchMode(m){
 if(m!==3)reference=m;
 if(m===3)compare=false;
 mode=compare?3:m;range();ui()
}
function ground(x,y){
 const m=compare&&center(x,y)[0]<w*cut?reference:mode;
 return m===3?ridge(x,y):relief(x,y)*(m===1?.57:1)
}
function pathLine(a,i){
 const active=i===selected;
 let pts=a.line.map(([x,y])=>center(x,y,(ground(x,y))+.6));
 c.save();c.globalAlpha=active?.94:.67;c.lineCap='round';c.beginPath();pts.forEach(([x,y])=>c.lineTo(x,y));
 c.strokeStyle='#392d18';c.lineWidth=4;c.stroke();c.setLineDash([7,4]);c.strokeStyle='#ffdb91';c.lineWidth=2.1;c.stroke();
 const [x,y]=pts.at(-1);c.fillStyle='#ffe4a0';c.beginPath();c.arc(x,y,3.9,0,7);c.fill();c.restore();
}
function flatRanks(p,a){
 const [x,y]=center(p.x,p.y);let k=clamp(zoom,.55,2.4);
 c.save();c.translate(x,y);c.scale(k,k);c.rotate(0);
 for(let j=0;j<(a.horse?6:12);j++){
 const n=a.horse?3:4,h=a.horse?21:15,dx=(j%n-(n-1)/2)*(a.horse?14:9),dy=(Math.floor(j/n)-.8)*7;
 c.fillStyle='#19170968';c.beginPath();c.ellipse(dx,dy+2,h*.33,h*.11,.08,0,Math.PI*2);c.fill();
 c.drawImage(sprites,a.color==='#254f69'?0:72,a.horse?0:96,72,96,dx-h*.375,dy-h*.87,h*.75,h)
 }c.restore();
}
function banner(a,i,p){
 const [x,y]=center(p.x,p.y,ground(p.x,p.y));
 let k=clamp(Math.sqrt(zoom)*.95,.82,1.25),ht=clamp(zoom*12,8,42)+40*k;
 let side=i%2===0?-1:1;
 const X=x+side*13*k,Y=y-ht;
 if(x< -50||x>w+50||y<0||y>h+100)return;
 if(i===selected){c.beginPath();c.ellipse(x,y,23*zoom,13*zoom,0,0,Math.PI*2);c.strokeStyle='#ffdb84';c.lineWidth=2;c.stroke()}
 prevLayout.push({x:X,y:Y+15*k,ax:x,ay:y,i});
 c.save();c.translate(x,y);c.lineWidth=3;c.strokeStyle='#2b2016';c.beginPath();c.moveTo(0,1);c.lineTo(0,-ht-4);c.stroke();c.lineWidth=1.38;c.strokeStyle='#e5bd76';c.stroke();
 c.translate(0,-ht);c.scale(k,k);
 let dx=Math.sin(clock*2.3+i)*1.65;
 let grad=c.createLinearGradient(0,0,side*28,2);grad.addColorStop(0,'#201e1a');grad.addColorStop(.18,a.color);grad.addColorStop(.54,i<3?'#3e7082':'#b14d33');grad.addColorStop(1,i<3?'#142e45':'#62251b');
 c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(10*side,-3+dx,29*side,1+dx);c.lineTo(26*side,14+dx);c.lineTo(29*side,28+dx);c.quadraticCurveTo(14*side,25+dx,0,30);c.closePath();
 c.strokeStyle='#2a1d14';c.lineWidth=4;c.stroke();c.fillStyle=grad;c.fill();c.strokeStyle='#e2c58b';c.lineWidth=1.4;c.stroke();
 c.font='bold 19px KaiTi,serif';c.textAlign='center';c.textBaseline='middle';c.lineWidth=2.8;c.strokeStyle='#201b13';c.strokeText(a.sign,14*side,15);c.fillStyle='#fff1c6';c.fillText(a.sign,14*side,15);c.restore()
}
function label(){
 const [x,y]=center(478,344,19);c.save();c.translate(x,y-14);c.textAlign='center';c.font='bold 20px KaiTi,serif';
 const g=c.createLinearGradient(-49,0,49,0);for(const [i,v]of [[0,'#1a211800'],[.28,'#162019d9'],[.72,'#162019d9'],[1,'#16201900']])g.addColorStop(i,v);
 c.fillStyle=g;c.fillRect(-49,-16,98,30);c.fillStyle='#ffedbe';c.shadowBlur=3;c.shadowColor='black';c.fillText('襄 阳',0,6);c.restore()
}
function render(t){
 frameId=0;
 const dt=clamp((t-last)/1000||0,0,.09);last=t;
 if(anim){let a=clamp((t-anim.start)/400,0,1),v=a*a*(3-2*a);[cx,cy,zoom,el,az]=anim.from.map((x,i)=>mix(x,anim.dst[i],v));range();if(a>=1)anim=null}
 if(live)clock+=dt;
 const time=Math.min(1,clock/27),units=troops?tracks.map(a=>position(a,time)):[];
 const v={cx,cy,w,h,zoom,el,az};
 paint(v,mode,clock,units,0);
 if(compare)paint(v,reference,clock,units,cut);
 c.clearRect(0,0,w,h);prevLayout=[];
 if(troops){
 if(paths||selected>=0)tracks.forEach((a,i)=>{if(paths||selected===i)pathLine(a,i)});
 if(flat){c.save();units.forEach((p,i)=>flatRanks(p,tracks[i]));c.restore()}
 }
 if(!clean){label();units.forEach((p,i)=>banner(tracks[i],i,p))}
 if(clock>=27&&live){live=false;ui()}
 frames++;if(t-lastfps>850){rate=Math.round(frames*1000/(t-lastfps));lastfps=t;frames=0}
 $('fps').textContent=live?(rate?rate+' FPS':'— FPS'):(clock>=27?'已抵达':'已暂停');
 if(live||anim)draw();
}
document.querySelectorAll('[data-mode]').forEach(o=>o.onclick=()=>switchMode(+o.dataset.mode));
document.querySelectorAll('[data-shot]').forEach(o=>o.onclick=()=>go(+o.dataset.shot));
$('play').onclick=()=>{if(clock>=27)clock=0;live=!live;frames=0;last=lastfps=performance.now();ui()};
$('restart').onclick=()=>{clock=0;live=true;frames=0;last=lastfps=performance.now();ui()};
$('troops').onclick=()=>{troops=!troops;selected=-1;ui()};
$('paths').onclick=()=>{paths=!paths;ui()};
$('compare').onclick=()=>{compare=!compare;mode=3;range();ui()};
$('compass').onclick=()=>{tilt=0;glide(cx,cy,zoom,baseAngle,0);ui()};
$('tilt').onclick=()=>{tilt=(tilt+1)%3;glide(cx,cy,zoom,[baseAngle,.64,1.075][tilt],[0,-.12,.13][tilt]);ui()};
$('hide').onclick=$('show').onclick=()=>{clean=!clean;ui()};
$('plus').onclick=()=>magnify(1.32);$('minus').onclick=()=>magnify(1/1.32);
const slider=$('swipe');
slider.onpointerdown=e=>{slider.setPointerCapture(e.pointerId)};
slider.onpointermove=e=>{if(slider.hasPointerCapture(e.pointerId)){cut=clamp(e.clientX/w,.16,.84);ui()}};
ink.oncontextmenu=e=>e.preventDefault();
ink.onwheel=e=>{e.preventDefault();magnify(Math.exp(-clamp(e.deltaY,-220,220)*.0019),e.clientX,e.clientY)};
const fingers=new Map();let drag=false,dist0;
ink.onpointerdown=e=>{ink.setPointerCapture(e.pointerId);anim=null;fingers.set(e.pointerId,[e.clientX,e.clientY]);drag=fingers.size>1;dist0=0};
ink.onpointermove=e=>{
 if(!fingers.has(e.pointerId))return;
 const a=fingers.get(e.pointerId),dx=e.clientX-a[0],dy=e.clientY-a[1];
 if(!drag&&Math.hypot(dx,dy)<4)return;
 drag=true;fingers.set(e.pointerId,[e.clientX,e.clientY]);shot=-1;
 if(fingers.size===2){let [u,v]=[...fingers.values()],d=Math.hypot(u[0]-v[0],u[1]-v[1]);if(dist0>3)zoom=clamp(zoom*d/dist0,min,max);dist0=d}
 else if(e.buttons===2&&mode&&!flat){az=clamp(az+dx*.003,-.29,.29);el=clamp(el-dy*.003,.61,1.16)}
 else move(-dx,-dy);
 range();ui()
};
ink.onpointerup=ink.onpointercancel=e=>{
 if(!drag&&e.type==='pointerup'&&e.button===0){
 const n=prevLayout.find(a=>Math.hypot(a.x-e.clientX,a.y-e.clientY)<23||Math.hypot(a.ax-e.clientX,a.ay-e.clientY)<20*zoom);
 selected=n&&n.i!==selected?n.i:-1;ui()
 }
 fingers.delete(e.pointerId)
};
window.onkeydown=e=>{
 if(e.code==='Space'){e.preventDefault();$('hide').click()}
 if(/^[123]$/.test(e.key))switchMode(+e.key);
 if(e.key==='Escape'){clean=false;compare=false;selected=-1;ui()}
};
window.onresize=resize;
photo.src='data:image/webp;base64,@TERRAIN';
sprites.src='data:image/webp;base64,@SPRITES';
(async()=>{
 try{
 if(backup){
  const cover=new Image();cover.src=backup[2];
  await cover.decode();
  $('load').style.backgroundImage='linear-gradient(#101f20bc,#101d1ee0),url('+cover.src+')';
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
 }
 await Promise.all([photo.decode(),sprites.decode()]);
 try{paint=renderer($('land'),photo)}catch(e){if(!backup)throw e;console.warn(e)}
 if(!paint){
  if(!backup)throw Error('此版本需要 WebGL 2');
  flat=true;
  const copies=backup.map(url=>{let i=new Image();i.src=url;return i});
  await Promise.all(copies.map(i=>i.decode()));
  const cv=document.createElement('canvas');cv.id='land';$('land').replaceWith(cv);
  const ctx=cv.getContext('2d');
  paint=(v,m,clock,units,cut)=>{
   ctx.save();ctx.setTransform(dpr,0,0,dpr,0,0);
   if(cut){ctx.beginPath();ctx.rect(0,0,w*cut,h);ctx.clip()}
   const [x,y]=center(m?X0:-1560,m?Y0:-324),i=m?copies[m-1]:photo;
   ctx.drawImage(i,x,y,i.naturalWidth*zoom,i.naturalHeight*zoom);
   ctx.restore()
  }
 }
 ready=true;resize();lastfps=performance.now();ui();$('load').hidden=true;app.dataset.ready='true'
 }catch(e){$('load').textContent='未能载入山河 · '+e.message;console.error(e)}
})();