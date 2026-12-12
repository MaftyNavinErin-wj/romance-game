// Geography for the second 3D pass. The camera and scene anchors stay in plan pixels.
function ridge(x,y){
 const a=relief(x,y);
 if(a<2.4)return a;
 const s=x+y*.49,t=y-x*.17;
 const warp=(noise(s/67,t/31)-.5)*37+(noise(s/19,t/34)-.5)*17;
 const r=(u,v)=>1-Math.abs(noise(u,v)*2-1);
 const run=s+warp;
 const b=r(run/47,t/69)*.53+r(run/22,t/37)*.28+r((run+t*.45)/11,t/14)*.13+r(run/6,t/8)*.06;
 const spine=(b-.46)*Math.min(47,8+a*.47);
 const terrace=1.24*Math.sin(a*.52+b*5);
 return Math.max(.2,a*.94+ramp(2.4,27,a)*(spine+terrace));
}
// Dense strips of rice and wheat, divided by raised earth, interleaved with fallow land.
// The warp is applied to the whole domain in the shader so connected banks stay connected.
function paddies(){
 const c=surface(DX*1.5,DY*1.5),g=c.getContext('2d');g.scale(1.5,1.5);
 g.translate(-X0,-Y0);g.fillStyle='#757e59';g.fillRect(X0,Y0,DX,DY);
 const rice=['#8b926f','#818e69','#7a8863','#899370','#939771','#909472','#868d6c','#7d8963'];
 const wheat=['#9e976c','#a99c76','#958e6f','#a59c78','#9d9a73','#919568'];
 const wet=['#768770','#7f9084','#879579','#788e81','#708375'];
 const node=(i,j)=>[i*166+Math.sin(j*.98+i*.41)*47+noise(i*6,j*2)*73,j*102+Math.sin(i*.68+j*.44)*56+noise(i*3+77,j*2)*53];
 const lerp=(p,q,s)=>[mix(p[0],q[0],s),mix(p[1],q[1],s)];
 function tile(a,b,d,e,depth,set){
  let w=Math.hypot(a[0]-b[0],a[1]-b[1]),h=Math.hypot(a[0]-e[0],a[1]-e[1]);
  if(depth>0&&w*h>1890&&(depth>=3||rnd()<.8)){
   const u=.28+.44*rnd(),v=u+(rnd()-.5)*.27;
   if(w>h*(.83+rnd()*1.35)){
    const p=lerp(a,b,u),q=lerp(e,d,v);
    tile(a,p,q,e,depth-1,set);tile(p,b,d,q,depth-1,set)
   }else{
    const p=lerp(a,e,u),q=lerp(b,d,v);
    tile(a,b,q,p,depth-1,set);tile(p,q,d,e,depth-1,set)
   }
   return
  }
  if(rnd()<.12)return;
  g.beginPath();g.moveTo(...a);g.lineTo(...b);g.lineTo(...d);g.lineTo(...e);g.closePath();
  const pal=rnd()<.22?rice:set;
  g.fillStyle=pal[Math.floor(rnd()*pal.length)];g.fill();
  const flooded=pal===wet;
  g.save();g.clip();
  if(rnd()<.87){
   const n=Math.max(2,Math.round(h/(1.6+rnd()*1.7)));
   for(let j=0;j<n;j++){
    const p=lerp(a,e,j/n),q=lerp(b,d,j/n);
    g.beginPath();g.moveTo(...p);g.lineTo(...q);
    g.strokeStyle=rnd()<.27?'#fff0b732':flooded?'#33462f40':'#36371838';g.lineWidth=rnd()*.4+.53;g.stroke();
   }
  }
  g.restore();
  g.strokeStyle='#34412e88';g.lineWidth=1.1+.51*rnd();g.stroke();
  g.beginPath();g.moveTo(a[0],a[1]-.55);g.lineTo(b[0],b[1]-.55);g.lineTo(d[0]+.35,d[1]-.55);
  g.strokeStyle=flooded?'#d4c69793':'#d8cb9674';g.lineWidth=.77;g.stroke()
 }
 for(let i=-6;i<=12;i++)for(let j=-5;j<=16;j++){
  let n=rnd();tile(node(i,j),node(i+1,j),node(i+1,j+1),node(i,j+1),4,n<.12?wet:n<.41?wheat:rice);
 }
 return c
}
// The blue channel is a continuous depth profile near the shoreline.
// Green stores the road profile. Red contains the local shade.
function valleyMap(start,plots,verge=false){
 const c=surface(DX,DY),g=c.getContext('2d',{willReadFrequently:true});
 g.fillStyle='#000';g.fillRect(0,0,DX,DY);
 g.translate(-X0,-Y0);g.lineCap='round';g.lineJoin='round';
 for(const l of [han,lower]){
  const ar=curve(l,6);
  for(let k=16;k>=1;k--){
   let b=255-15*k;
   g.strokeStyle='rgb(0,0,'+b+')';
   for(let i=1;i<ar.length;i++){
    const a=ar[i-1],d=ar[i];
    g.lineWidth=(a[2]+d[2])*.5+(k-9)*2;
    if((a[2]+d[2])*.5+(k-9)*2<.1)continue;
    g.beginPath();g.moveTo(a[0],a[1]);g.lineTo(d[0],d[1]);g.stroke()
   }
  }
 }
 const brush=surface(40,40),b=brush.getContext('2d');
 const pen=b.createRadialGradient(20,20,0,20,20,20);
 pen.addColorStop(0,'#f78400f2');pen.addColorStop(.31,'#e85400ac');pen.addColorStop(.66,'#6d410071');pen.addColorStop(1,'#60320000');
 b.fillStyle=pen;b.fillRect(0,0,40,40);
 g.globalCompositeOperation='lighter';
 for(let i=start;i<footprints.length;i++){
  const [x,y,r]=footprints[i];g.drawImage(brush,x-r*1.78,y-r*1.5,r*4.34,r*3.34);
 }
 g.globalCompositeOperation='source-over';
 // Store the path shoulder profile separately to avoid dark path outlines.
 const road=surface(DX,DY),rc=road.getContext('2d',{willReadFrequently:true});
 rc.translate(-X0,-Y0);rc.lineCap=rc.lineJoin='round';
 for(const [x,y,u,v,w,d] of plots){
  rc.beginPath();rc.ellipse(x,y,w+3.5,d+3,.09,0,Math.PI*2);
  rc.fillStyle='#8e0000';rc.fill();
  if(Math.hypot(u-x,v-y)<30){
   rc.beginPath();rc.moveTo(x,y);rc.quadraticCurveTo((x+u)/2+1.4,(y+v)/2+2.5,u,v);
   rc.strokeStyle='#aa0000';rc.lineWidth=1.7;rc.stroke()
  }
 }
 for(let k=10;k>=1;k--){
  rc.strokeStyle='rgb('+Math.floor(270-25*k)+',0,0)';
  for(const [i,p]of lanes.entries()){
   rc.lineWidth=(i<4?.95:.55)*k+1;
   let line=p;
   if(i===1)line=[...p.slice(0,4),[539,501],[539,514],[554,535],...p.slice(5)];
   if(i===9)line=[[483,473],[525,474],[548,472],...p.slice(1)];
   if(verge){
    // End minor paths on the bank and carry the towpath to the jetty.
    if(i===10)line=[...p.slice(0,5),[412,518],[435,531],[471,547],[513,552],[554,547]];
    if(i===16)line=[...p.slice(0,3),[435,531]];
    if(i===17)line=[[765,437],[722,480],[675,526],[625,498],[574,501],[539,501]];
    if(i===11)line=[[653,673],[644,600],[628,566],[608,553],[554,547]];
    if(i===5)line=[[631,386],[690,353],[801,337],[864,388],[912,427],[948,441]];
    if(i===3)line=[[540,384],[636,391],[722,399],[765,436],[822,426],[948,441],[1034,503],[1107,520],[1234,547],[1443,548]];
   }
   rc.beginPath();for(const q of curve(line))rc.lineTo(...q);rc.stroke();
  }
 }
 const b1=g.getImageData(0,0,DX,DY),b2=rc.getImageData(0,0,DX,DY);
 for(let j=0;j<b1.data.length;j+=4)b1.data[j+1]=b2.data[j];
 g.putImageData(b1,0,0);
 return c
}
// Sunlit tops, mids and dark interior branches are drawn in depth order for each species.
function woodlandAtlas(){
 const c=surface(1024,512),g=c.getContext('2d');
 for(let i=0;i<8;i++){
  g.save();g.translate(256*(i%4)+128,256*(i>>2)+245);
  const pine=i===0,willow=i===3;
  const base=[[67,88,56],[83,99,57],[102,112,60],[112,122,66],[78,100,66],[63,88,59],[81,96,53],[106,111,67]][i];
  g.fillStyle='#3b3222';g.beginPath();g.moveTo(-8,8);g.lineTo(0,-183);g.lineTo(8,8);g.fill();
  const canopy=[];
  for(let j=0;j<114;j++){
   const angle=rnd()*6.283,t=rnd(),r=(pine?(1-t)*.51+.047:Math.pow(1-(t-.5)**2*4,.68))*(.31+.69*Math.sqrt(rnd()));
   const x=r*Math.cos(angle)*(pine?84:85)+Math.sin(t*7+i*2)*13,y=-15-t*(pine?204:181),z=r*Math.sin(angle);
   canopy.push({x,y,z,r:pine?10+13*(1-t):10+rnd()*17,k:.37+.22*z-.0024*x+.64*t+rnd()*.23});
  }
  canopy.sort((a,b)=>a.z-b.z);
  for(let {x,y,r,k} of canopy){
   const fill=v=>'rgb('+[base[0]*v**1.27+5,base[1]*v**1.12+7,base[2]*v*.85+13].map(Math.floor).join(',')+')';
   g.fillStyle=fill(k*.68);g.beginPath();g.ellipse(x,y,r*.73,r*.66,0,0,6.29);g.fill();
   for(let j=0;j<46;j++){
    const a=rnd()*6.283,d=Math.sqrt(rnd()),u=Math.cos(a)*d,v=Math.sin(a)*d;
    const shade=(.79+rnd()*.43-.16*u-.24*v)*k;
    g.fillStyle=fill(shade);
    g.beginPath();g.ellipse(x+u*r,y+v*r*(pine?.6:1),2+rnd()*4,willow?10:2+rnd()*4,pine?.65*Math.sign(x):rnd(),0,6.29);g.fill()
   }
  }
  g.restore()
 }
 return c
}
function wildwood(tri,z,mask){
 function plant(x,y,r){
  if(mask(x,y,0)>92||mask(x,y,1)>35||Math.abs(x-478)<92&&Math.abs(y-385)<51||Math.abs(x-553)<22&&Math.abs(y-519)<42||Math.abs(x-370)<26&&Math.abs(y-418)<10)return;
  const h=z(x,y);
  const rr=r*.93;
  const k=rnd()*1.05+1.64;
  const w=rr*1.36,l=rr*k,i=Math.floor(rnd()*8);
  footprints.push([x,y,r]);
  // An inset root and a slightly upright card prevent detached crowns above steep slopes.
  const p=(s,up)=>[x+s*w,(y+(up?-.48*l:.13*l))/pitch,h+(up?.89*l:-.36*l),(i%4+(s<0?.005:.995))/4,((i>>2)+(up?.005:.995))/2];
  const a=p(-1,false),b=p(1,false),c=p(1,true),d=p(-1,true);
  tri(a,b,c,'#ffffff');tri(c,d,a,'#ffffff');
 }
 for(let i=0;i<68500;i++){
  const x=X0+10+rnd()*(DX-20),y=Y0+6+rnd()*(DY-12),h=z(x,y);
  const large=noise(x/90,y/53),patch=noise(x/22,y/21);
  const cover=.58*large+.42*patch+(h>6?.18:0)-(h>74?.07:0);
  if(cover<(h<5?.79:.50))continue;
  const rad=1.9+rnd()*(h>5?4.8:3.6);
  plant(x,y,rad);
  if(rnd()<.78)plant(x+rad*1.05,y+rad*.8,rad*.73)
 }
 for(const [x,y,w,d,count] of [[727,375,47,14,64],[363,318,48,18,94],[481,292,83,15,60],[727,596,35,13,82],[262,535,62,16,64],[23,147,123,28,230],[645,259,91,28,105],[875,574,89,14,100],[605,436,23,11,21],[192,741,80,25,128],[409,769,99,28,160],[1041,550,45,12,29],[843,214,68,35,62],[308,58,90,32,270],[918,362,49,19,49],[1192,304,95,127,407],[1084,212,95,49,217],[1225,104,91,44,230]]){
  for(let j=0;j<count;j++)plant(x+(rnd()+rnd()-1)*w,y+(rnd()+rnd()-1)*d,1.65+rnd()*4.94);
 }
 for(const line of [han,lower]){
  const pts=curve(line,32);
  for(let j=1;j<pts.length;j++){
   const [x,y,w]=pts[j],dx=x-pts[j-1][0],dy=y-pts[j-1][1],l=Math.hypot(dx,dy)||1;
   for(let s of [-1,1]){
    const thicket=noise(x/34,y/21+s*53);
    if(rnd()>thicket*.89)continue;
    for(let n=0;n<(thicket>.62?5:2);n++){
     const a=(w*.52+1+rnd()*10)*s;
     plant(x-dy/l*a+rnd()*9-4,y+dx/l*a+rnd()*7-3,(1.15+4.5*rnd())*(n===0?.54:1))
    }
   }
  }
 }
 for(const path of lanes)for(const [x,y] of curve(path,39)){
  if(rnd()<.24&&noise(x/41,y/37)>.33){
   const a=x+rnd()*12-6,b=y+(rnd()<.5?1:-1)*(6+rnd()*8);
   plant(a,b,1.65+rnd()*3.65);
   if(rnd()<.46)plant(a+4,b+3,1.1+rnd()*2);
  }
 }
 // The fortified town sits on a narrow belt of planted ground.
 for(let j=0;j<152;j++){
  const x=392+rnd()*172,y=424+rnd()*13-(x-478)*.056;
  if(Math.abs(x-479)>19)canopy(tri,x,y,.09,1.35+rnd()*3.75)
 }
 for(let j=0;j<92;j++){
  const x=j%2?387+rnd()*9:559+rnd()*10,y=341+rnd()*83;
  if(Math.abs(y-387)>10)canopy(tri,x,y,z(x,y),2+rnd()*3.3);
 }
}
// Angular weathered shelves and fragmented scree. A cluster shares a direction of bedding.
function outcrops(tri,z,mask,bankOnly=false){
 const palettes=[['#666552','#7b7764','#89816d'],['#525951','#6d715f','#888979'],['#606245','#7b775e','#938b75']];
 function ledge(x,y,r,h,angle,pal){
  const bottom=z(x,y)-r*.68;
  let lo=[],top=[],cap=[];
  const ca=Math.cos(angle),sa=Math.sin(angle),k=.34+rnd()*.42;
  for(let i=0;i<5;i++){
   const a=(i+rnd()*.42)*Math.PI*.4,m=r*(.81+rnd()*.36);
   const u=m*Math.cos(a),v=m*k*Math.sin(a),dx=u*ca-v*sa,dy=(v*ca+u*sa)*.72;
   lo.push(xy(x+dx,y+dy,bottom-.3*r));
   const t=bottom+h*(.8+rnd()*.22)-dy*.1;
   top.push(xy(x+dx*.82-r*.14,y+dy*.83,t));
   cap.push(xy(x+dx*.57-r*.12,y+dy*.6,t+h*.12))
  }
  for(let i=0;i<5;i++){
   const j=(i+1)%5;
   tri(lo[i],lo[j],top[j],pal[0]);tri(top[j],top[i],lo[i],pal[1]);
   tri(top[i],top[j],cap[i],pal[1]);tri(cap[i],cap[j],top[j],pal[2]);
  }
  for(let i=2;i<5;i++)tri(cap[0],cap[i-1],cap[i],pal[2]);
 }
 for(let i=0;!bankOnly&&i<1660;i++){
  let x=rnd()*1770-260,y=rnd()*924-145;
  if(z(x,y)<16||noise(x/51,y/24)<.34)continue;
  const a=-.42+rnd()*.4,p=palettes[Math.floor(rnd()*3)];
  for(let j=0;j<4;j++){
   const r=1.65+rnd()*7.7;
   ledge(x,y,r,r*(1.06+rnd()*.68),a,p);
   x+=r*.74;y+=r*(a+rnd()*.53)
  }
 }
 for(const [x,y,w] of curve(han,25)){
  if(x< -245||x>1270||rnd()>.42||Math.abs(x-550)<21)continue;
  const s=rnd()>.5?1:-1;
  for(let i=0;i<4;i++){
   let a=x+rnd()*11-5,b=y+s*(w*.53+rnd()*4-1);
   if(mask(a,b,1)>30)continue;
   const r=.6+rnd()*2.17;ledge(a,b,r,r*1.18,-.3,palettes[1]);
  }
 }
}

// Small-scale working landscape: seed heads on the bank, boat awnings and landing steps.
function riverLife(tri,z,mask){
 const rush=['#80804a','#a29b62','#7c804d','#545f3c','#6a7649','#b0a96e'];
 const plant=(x,y,r)=>{
  const k=z(x,y)-.1;
  for(let j=0;j<7;j++){
   const a=x+(rnd()-.5)*r*1.84,b=y+(rnd()-.5)*r*.73;
   const ht=r*(.51+rnd()*.96),dx=r*(rnd()-.66)*.7;
   tri(xy(a-.22*r,b,k),xy(a+.25*r,b,k),xy(a+dx,b-.19*r,k+ht),rush[Math.floor(rnd()*6)]);
  }
 };
 const pts=curve(han,46);
 for(let i=1;i<pts.length;i++){
  const [x,y,w]=pts[i],dx=x-pts[i-1][0],dy=y-pts[i-1][1],l=Math.hypot(dx,dy)||1;
  if(x< -173||y>1050||Math.abs(x-548)<16)continue;
  for(const s of [-1,1]){
   if(noise(x/26+s*2,y/18)<.42||rnd()>.66)continue;
   for(let j=0;j<5;j++){
    const d=(w*.49+rnd()*4.76)*s,a=x-dy*d/l+rnd()*7-3,b=y+dx*d/l+rnd()*6-3;
    if(!mask(a,b,1))plant(a,b,.76+rnd()*1.61);
   }
  }
 }
 // Fine verge at the edge of roads, with breaks at junctions.
 for(const path of lanes)for(const [x,y]of curve(path,38)){
  if(noise(x/25,y/18)<.47||rnd()>.51)continue;
  for(let j=0;j<3;j++){
   const a=x+(rnd()-.5)*12,b=y+(rnd()-.5)*11;
   if(mask(a,b,1)===64&&mask(a,b,0)===0)plant(a,b,.43+rnd()*.87);
  }
 }
 for(const [x,y] of [[554,515],[541,531]]){
  // Split-bamboo rain cover and timber gunwales.
  const rib=(u,j)=>xy(x-1+u,y+Math.cos(j*.5236)*2.41,4.3+1.93*Math.sin(j*.5236));
  for(let i=0;i<6;i++){
   const a=rib(-3.84,i),b=rib(3.84,i),d=rib(-3.84,i+1),e=rib(3.84,i+1);
   tri(a,b,d,'#9e855d');tri(d,b,e,'#a68a64');
   for(const t of [-3.8,-1.28,1.28,3.8]){
    const up=(u,j)=>{const p=rib(u,j);p[2]+=.15;return p};
    tri(up(t-.16,i),up(t+.16,i),up(t-.16,i+1),'#644b35');
    tri(up(t-.16,i+1),up(t+.16,i),up(t+.16,i+1),'#644b35');
   }
  }
  for(const s of [-1,1])for(let j of [-5.5,4.4,6.2])box3(tri,x+j,y+2.2*s,1.68,.14,.18,1.53,'#936b48');
 }
 for(const [x,y,s]of [[539,505,-1],[554,541,1]]){
  for(let j=0;j<5;j++)box3(tri,x,y+s*(.67+j),.05,4,.57,2.54-.39*j,'#685542','#9a876a');
  for(const i of [-1,1])box3(tri,x+i*4.26,y+s*2,.1,.43,.45,4.2,'#665448');
 }
}