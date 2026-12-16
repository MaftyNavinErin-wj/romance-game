const breatheQ=()=>new Promise(resolve=>setTimeout(resolve,0));
const pointGlobalQ=point,Q={zone:null,cache:null,hits:[],fit:false,quiet:false,selected:null,leaving:false,busy:false};
const regionQ=id=>basinsQ.find(r=>Object.hasOwn(r.towns,id));
function menuQ(){
 $('routesQ').innerHTML=basinsQ.map(z=>buttonO('basin-'+z.id,z.short)).join('')
}
function viewQ(t,all=false){
 const {origin:[ox,oy]}=Q.cache,[a,b,u,v,e,r]=Q.zone.view;
 if(t)return [ox+t.u,oy+clamp(t.v+20,-65,1110),Math.min(w/515,h/391,2.65),.67,-.205];
 if(all){
 const p=Q.cache.towns.map(t=>[t.u,t.v]),X=p.map(q=>q[0]),Y=p.map(q=>q[1]);
 const l=Math.min(...X),d=Math.max(...X),top=Math.min(...Y),bottom=Math.max(...Y);
 return [ox+(l+d)/2,oy+(top+bottom)/2-15,Math.min(w/(d-l+355),h/(bottom-top+340)),.71,0]
 }
 return [ox+a,oy+b,Math.min(w/u,h/v),e,r]
}
function syncQ(){
 const z=Q.zone;
 $('o').classList.toggle('surveyQ',!!z);
 for(let b of $('routesQ').children)b.classList.toggle('selected',z&&b.dataset.o==='basin-'+z.id);
 if(!z)return;
 $('titleQ').innerHTML='<b>'+z.title+'</b><span>'+z.scene+'</span>';
 $('townsQ').innerHTML=Q.cache.towns.map(t=>buttonO('spot-'+t.id,t.name,t.id===Q.selected?'selected':'')).join('');
 document.querySelector('[data-o=qText]').textContent=Q.quiet?'显字':'隐字';
 $('guideQ').textContent=Q.selected?[cityP(Q.selected).state,cityP(Q.selected).name,realmP(cityP(Q.selected).fac).name].join('　·　'):'点城定位　·　拖动平移　·　右拖旋转';
}
function openQ(z,id){
 if(!z||Q.busy||play||N.active)return;
 if(Q.zone===z){focusQ(id);return}
 $('indexP').hidden=true;Q.busy=true;anim=null;P.over=P.filter=P.selected=null;P.fit=false;tipP();clearHover();
 $('busyQ').hidden=false;$('busyQ').textContent=z.title+'　·　展卷中';
 requestAnimationFrame(()=>requestAnimationFrame(async()=>{
  const change=!!Q.zone;
  try{
   if(Q.cache?.zone!==z){
    if(Q.cache){Q.cache.canvas.getContext('webgl2').getExtension('WEBGL_lose_context')?.loseContext();Q.cache=null}
    const cv=surface(ink.width,ink.height);
    Q.cache=await terrainQ(z,cv);Q.cache.zone=z
   }
   Q.zone=z;Q.leaving=false;Q.quiet=false;Q.selected=id||null;Q.fit=!id;Q.all=false;
   Q.cache.canvas.width=ink.width;Q.cache.canvas.height=ink.height;
   const dst=viewQ(Q.cache.towns.find(t=>t.id===id));
   if(change)camera(homeP(),true);
   syncQ();goP(dst,1360)
  }catch(e){Q.zone=null;syncQ();showWorldP(true);$('tipP').textContent='山川未能展开，请重新载入';console.error(e);throw e}
  finally{Q.busy=false;$('busyQ').hidden=true}
 }))
}
function focusQ(id,all=false){
 if(Q.leaving||Q.busy)return;
 const t=Q.cache.towns.find(t=>t.id===id);
 Q.selected=t?.id||null;Q.fit=!t;Q.all=all;syncQ();goP(viewQ(t,all),740)
}
function exitQ(){
 if(Q.busy||Q.leaving)return;
 Q.leaving=true;Q.fit=false;goP(homeP(),1030)
}
function resizeQ(){
 const cv=Q.cache.canvas;cv.width=ink.width;cv.height=ink.height;
 if(Q.fit)goP(viewQ(null,Q.all),0);else draw()
}
function limitQ(){
 if(anim||Q.leaving||!Q.cache)return;
 const [x,y]=Q.cache.origin;
 cx=x+clamp(cx-x,-236,1376);cy=y+clamp(cy-y,-152,1136)
}
function zoomQ(f,x=w/2,y=h/2){
 if(Q.leaving||Q.busy)return;
 const k=Math.min(3.8,(anim?.dst[2]||zoom)*f);if(anim?.duration>900)return;
 if(k<Math.max(homeP()[2]*1.15,viewQ(null,true)[2]*.76,.182)&&f<1)return exitQ();
 const [a,b]=offset(x-w/2,y-h/2);
 Q.fit=false;goP([cx+a*(1-zoom/k),cy+b*(1-zoom/k),k,el,az],165)
}
function frameQ(){
 if(Q.leaving&&!anim){
  Q.zone=null;Q.leaving=false;Q.hits=[];syncQ();showWorldP(true);return true
 }
 limitQ();P.wide=true;
 const {paint,origin:[x,y],canvas}=Q.cache;
 const d=ramp(homeP()[2]*1.08,Math.min(viewQ(null,true)[2]*.94,Math.max(.4,homeP()[2]*1.7)),zoom);
 land.style.opacity='0';ink.style.opacity=String(d);
 P.atlas.style.visibility=d<1?'visible':'hidden';
 if(d<1)chartP(d);
 c.clearRect(0,0,w,h);Q.hits=[];
 if(d>0){
  paint({cx:cx-x,cy:cy-y,w,h,el,az,zoom,board:.54,calm:.76,breeze:3},4,0,[],0);
  c.save();c.filter=Q.zone.tint;c.drawImage(canvas,0,0,w,h);c.restore();
  labelQ(d)
 }
 if(anim)draw();return true
}
function labelQ(d){
 const {towns,origin:[ox,oy],point,heightE}=Q.cache;
 const taken=[];c.save();c.globalAlpha=ramp(.39,.95,d);c.textAlign='center';c.textBaseline='middle';c.lineJoin='round';
 const inside=(x,y)=>x>0&&x<w&&y>0&&y<h;
 for(let t of towns){
  const [x,y]=center(t.u+ox,t.v+oy),size=t.size*zoom;
  if(!inside(x,y))continue;
  Q.hits.push({x,y,b:size*10,d:size*6,id:t.id});taken.push([x,y,size*10,size*6]);
 }
 if(!Q.quiet){
 const fits=(x,y,b,k)=>x>b+4&&x<w-b-4&&y>k+4&&y<h-k-4&&!taken.some(([u,v,r,s])=>Math.abs(u-x)<b+r+3&&Math.abs(v-y)<k+s+4);
 for(const selector of ['titleQ','townsQ','zoomQ','guideQ','routesQ','returnQ']){
  const b=$(selector).getBoundingClientRect();if(b.width)taken.push([b.x+b.width/2,b.y-area.offsetTop+b.height/2,b.width/2,b.height/2])
 }
 for(const t of towns){
  const [x,y]=center(t.u+ox,t.v+oy),size=t.size*zoom;
  if(!inside(x,y))continue;
  const active=Q.selected===t.id,dy=Math.max(26,size*6.8+16),b=t.capital?36:28;
  const [u,v]=[[x,y-dy],[x,y+dy],[x-b-size*10-8,y],[x+b+size*10+8,y]].find(([a,k])=>fits(a,k,b,12))||[x,y-dy];
  const fg=P.ink[t.fac];c.shadowColor='#211f1655';c.shadowBlur=5;c.fillStyle=active?fg:'#f8f3e3f5';c.fillRect(u-b,v-12,b*2,24);
  c.shadowBlur=0;c.lineWidth=1;c.strokeStyle=active?'#fff7e5':fg;c.strokeRect(u-b,v-12,b*2,24);c.font='17px XiaoWei';c.fillStyle=active?'#fff9e5':fg;
  c.fillText(t.name[0]+' '+t.name[1],u,v+.5);
  Q.hits.unshift({x:u,y:v,b,d:13,id:t.id});taken.push([u,v,b,13])
 }
 for(const [name,q,r,du,dv,theta] of Q.zone.notes){
  const [a,b]=point(q,r),[u,v]=[a+du,b+dv],[x,y]=center(u+ox,v+oy,heightE(u,v));
  if(!fits(x,y,name.length*10,14))continue;
  c.save();c.translate(x,y);c.rotate(theta+az*.8);c.font='19px XiaoWei';
  c.shadowColor='#272717';c.shadowBlur=4;c.lineWidth=3;c.strokeStyle='#332e2259';c.strokeText(name,0,0);c.fillStyle='#fff5d9d9';c.fillText(name,0,0);c.restore();
 }
 }
 c.restore()
}
function pickQ(x,y){return Q.hits.find(t=>Math.abs(x-t.x)<t.b&&Math.abs(y-t.y)<t.d)}
function tapQ(x,y,b){
 if(b===2)return exitQ();const t=pickQ(x,y);if(t)focusQ(t.id)
}
function actionQ(id){
 if(Q.busy||Q.leaving)return true;
 if(id.startsWith('basin-')){openQ(basinsQ.find(t=>t.id===id.slice(6)));return true}
 if(!Q.zone)return false;
 if(id.startsWith('spot-'))focusQ(id.slice(5));
 if(id==='qText'){Q.quiet=!Q.quiet;syncQ();draw()}
 if(id==='qHome')focusQ(null,true);
 if(id==='qBack')exitQ();
 if(id==='qPlus'||id==='qMinus')zoomQ(id==='qPlus'?1.35:1/1.35);
 return true
}
