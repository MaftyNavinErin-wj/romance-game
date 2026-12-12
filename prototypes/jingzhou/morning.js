// E — ravines and stepped shoulder ridges. Keep the flood plain and city pad fixed.
function escarpment(x,y){
 const a=ridge(x,y);
 if(a<6)return a;
 const s=x*.72+y*.84,t=y*.86-x*.41;
 const k=14*noise(s*.046,t*.021)+32*noise(s*.019,t*.017);
 const spur=1-Math.abs(noise((s+k)*.027,t*.008)*2-1);
 const upper=ramp(6,42,a);
 return a+upper*(a*.074+(spur-.48)*Math.min(23,a*.29)+1.38*Math.sin(a*.39+t*.028));
}

// Irregular overlapping branch fans. Each of the 16 cells contains its own silhouette.
function hanCanopy(){
 const c=surface(1024,1024),g=c.getContext('2d');
 const colors=[[67,85,61],[69,87,57],[60,83,65],[81,95,58],
 [93,110,65],[98,108,59],[84,104,64],[96,108,65],
 [103,112,65],[78,94,58],[137,114,61],[96,111,63],
 [98,106,57],[75,95,60],[116,118,72],[91,108,68]];
 for(let i=0;i<16;i++){
  const species=i>>2,pine=species===0,slim=species===1,willow=species===3;
  const warm=colors[i];
  g.save();g.translate(i%4*256+127,Math.floor(i/4)*256+248);
  g.beginPath();g.rect(-127,-247,254,251);g.clip();
  const tone=v=>'rgb('+warm.map((n,j)=>Math.round(n*v+[4,8,13][j]*(1.3-v))).join(',')+')';
  function branch(x,y,xx,yy,w){
   g.lineWidth=w;g.strokeStyle='#493f2c';g.beginPath();g.moveTo(x,y);g.lineTo(xx,yy);g.stroke()
  }
  const lean=17*(rnd()-.5),ar=[];
  branch(0,1,lean,-175,7);
  for(let j=0;j<(pine?64:78);j++){
   let t=(j+rnd())/(pine?64:78),a=j*2.399+rnd()*.44;
   let width=pine?86*(1-t)**.69:slim?53*Math.pow(Math.sin(t*Math.PI),.53):willow?90*Math.pow(Math.sin(t*2.8),.45):81*Math.sin(t*2.65)**.47;
   width*=.43+.56*rnd();
   const x=lean*t+width*Math.cos(a),y=-(pine?54:36)-t*(willow?134:179)+rnd()*15,z=Math.sin(a)*width;
   branch(t*lean,y+(pine?-14:27),x,y,2.2);
   ar.push([x,y,z,(pine?11+13*(1-t):slim?11+9*rnd():13+17*rnd()),.56+.58*t-.0036*x+.0023*z+rnd()*.18]);
  }
  ar.sort((a,b)=>a[2]-b[2]);
  for(const [x,y,z,r,k]of ar){
   const fall=willow?rnd()*51:0;
   g.fillStyle=tone(k*.55);g.beginPath();g.ellipse(x,y,r*.89,pine?r*.41:r*.82,0,0,6.29);g.fill();
   for(let j=0;j<43;j++){
    const a=rnd()*6.283,d=Math.sqrt(rnd()),u=Math.cos(a)*d,v=Math.sin(a)*d;
    const h=(pine?.46:1)*r*v+(pine?Math.abs(u)*3:0);
    g.fillStyle=tone((.84+rnd()*.41-.22*u-.29*v)*k);
    g.beginPath();g.ellipse(x+u*r,y+h+fall*(.3+.6*d),willow?2.3:3+rnd()*4,willow?7+rnd()*14:pine?2:3+rnd()*4,willow?.13:pine?.37*Math.sign(x):a,0,6.29);g.fill()
   }
  }
  g.restore();
 }
 return c
}
function woodlandE(tri,z,mask,sites){
 const placed=[];
 function tree(x,y,r,sp){
  if(mask(x,y)>75||mask(x,y,1)>40||Math.abs(x-549)<19&&Math.abs(y-521)<34||Math.abs(x-369)<20&&Math.abs(y-418)<8)return;
  const h=z(x,y),s=r*(.87+rnd()*.31);
  if(h>10){
   const slope=Math.hypot(z(x+3,y)-h,z(x,y+3)-h);
   if(slope>3.18||(slope>2.1&&rnd()<.68))return;
  }
  const height=s*(sp===0?2.96:sp===1?3.04:sp===2?2.33:2.12);
  const wide=s*(sp===0?1.21:sp===1?1.22:sp===2?1.47:1.58);
  const species=sp*4+(sp===2&&rnd()<.78?(rnd()<.55?1:3):Math.floor(rnd()*4));
  const sx=rnd()<.5?1:-1;
  const v=(a,b)=>[x+a*wide,(y+(b?-.45:.105)*height)/pitch,h+(b?.91:-.29)*height,
   ((species%4)+(a*sx>0?.992:.008))/4,((species>>2)+(b?.008:.992))/4];
  const a=v(-1,0),b=v(1,0),c=v(1,1),d=v(-1,1);
  tri(a,b,c,'#ffffff');tri(c,d,a,'#ffffff');
  placed.push([x,y,s]);
 }
 for(const [x,y,r]of sites){
  const h=z(x,y),high=h>13,group=noise(x/63,y/39),near=mask(x+5,y)>70||mask(x-5,y)>70||mask(x,y-5)>70||mask(x,y+5)>70;
  const sp=near?3:high?(group<.31||rnd()<.17?0:2):group>.66&&rnd()<.6?1:2;
  tree(x,y,r*(high?.955:1.01),sp);
  if(r>3.1&&rnd()<(high?.45:.73)){
   for(let j=0;j<2;j++)tree(x+(rnd()-.5)*r*3.46,y+r*(.38+rnd()*.81),r*(.24+rnd()*.32),j?2:sp)
  }
 }
 // Slender poplars mark the watercourses. Mix low brush into the outer edge.
 for(const line of [han,lower])for(const [x,y,w] of curve(line,25)){
  if(rnd()>.33||noise(x/41,y/36)<.43)continue;
  const s=rnd()>.5?1:-1;
  for(let j=0;j<3;j++)tree(x+rnd()*12-6,y+s*(w*.51+4+rnd()*6),2.5+rnd()*2.7,j===1?1:3);
 }
 for(const v of placed)footprints.push(v);
}
