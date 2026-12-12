// All vegetation is rooted in the same coordinate system as the relief.
function xy(x,y,z){return [x,y/pitch,z]}
const footprints=[];
// Layered leaf crowns on oblique cards with projected cutout shadows.
function leafAtlas(){
 let c=surface(1024,512),ctx=c.getContext('2d');
 for(let i=0;i<8;i++){
   ctx.save();ctx.translate(i%4*256+128,Math.floor(i/4)*256+247);
   ctx.fillStyle='#50452a';ctx.beginPath();ctx.moveTo(-4,0);ctx.lineTo(0,-162);ctx.lineTo(5,0);ctx.fill();
   let slender=i===0||i===5,base=['#50633e','#4d6544','#6c7847','#647642','#475e42','#63764b','#516338','#66734c'][i];
   let hue=parseInt(base.slice(1),16),layers=[];
   function color(b){return 'rgb('+[((hue>>16)*b)|0,((hue>>8&255)*b)|0,((hue&255)*b+4)|0].join(',')+')'}
   for(let j=0;j<74;j++){
    let theta=rnd()*6.283,phi=rnd()*2-1,k=Math.sqrt(1-phi*phi)*Math.pow(rnd(),.58);
    let x=Math.cos(theta)*k*(slender?56:83),y=-124+phi*(slender?90:73),z=Math.sin(theta)*k;
    layers.push({x,y,z,r:12+rnd()*17,v:.68+.11*z-.0022*x-.002*(y+114)+rnd()*.35})
   }
   layers.sort((a,b)=>a.z-b.z);
   for(let {x,y,z,r,v} of layers){
    for(let k=0;k<36;k++){
     let a=rnd()*6.283,d=r*Math.sqrt(rnd()),xx=d*Math.cos(a),yy=d*Math.sin(a);
     ctx.fillStyle=color((v-(xx+yy)/r*.19)*(.78+rnd()*.46));
     ctx.beginPath();ctx.ellipse(x+xx,y+yy,1+rnd()*6,1.5+rnd()*4,rnd()*3.14,0,6.29);ctx.fill();
    }
   }
   ctx.restore()
 }return c
}
function canopy(tri,x,y,z,r){
 footprints.push([x,y,r]);
 const h=r*(1.95+rnd()*.98),w=r*1.36,i=Math.floor(rnd()*8);
 const p=(sign,high)=>[x+sign*w,(y+(high?-.625*h:0))/pitch,z+(high?.88*h:0), (i%4+(sign<0?.005:.995))/4, (Math.floor(i/4)+(high?.005:.995))/2];
 const a=p(-1,false),b=p(1,false),c=p(1,true),d=p(-1,true);
 tri(a,b,c,'#ffffff');tri(c,d,a,'#ffffff');
}
function buildGrove(tri,z,mask){
 function tree(x,y,r){if((Math.abs(x-372)<22&&Math.abs(y-417)<7)||(Math.abs(x-549)<21&&Math.abs(y-523)<28)||mask(x,y,0)>100||mask(x,y,1)>35||Math.abs(x-478)<96&&Math.abs(y-385)<53)return;canopy(tri,x,y,z(x,y)-.3,r*.91)}
 for(let i=0;i<87;i++){
  const x=395+rnd()*170,y=426+rnd()*14;
  if(Math.abs(x-479)>26&&rnd()<.64)canopy(tri,x,y-(x-478)*.055,.12,2.25+rnd()*3.4)
 }
 for(let i=0;i<65;i++){
  const x=rnd()<.5?395-rnd()*6:559+rnd()*6,y=344+rnd()*72;
  if(Math.abs(y-387)>8)canopy(tri,x,y,z(x,y),3.2+rnd()*3.4)
 }
 const clusters=[[335,232,75,27,80],[503,209,43,18,47],[583,165,70,19,75],[625,275,63,19,54],[683,299,42,25,48],[915,278,69,21,98],[981,352,68,42,103],[1058,219,87,33,98],[1206,409,130,78,165],[1230,125,113,83,195],[775,361,22,9,21],[867,401,32,12,18],[1112,545,62,19,35],[263,535,66,23,48],[209,737,61,18,55],[66,571,72,34,65],[487,41,37,29,47],[304,61,85,22,73],[204,91,68,21,49],[138,167,45,19,39],[27,30,68,32,65],[773,29,104,21,45],[710,601,25,15,21],[989,639,59,21,36],[898,689,39,37,47],[442,777,80,25,61],[1129,797,56,30,46],[177,387,36,14,15],[583,435,27,10,12],[197,312,31,9,17],[451,314,35,12,21],[839,189,79,20,51]];
 for(const [x,y,w,h,n] of clusters)for(let i=0;i<n;i++)tree(x+w*(rnd()+rnd()-1),y+h*(rnd()+rnd()-1),2.2+rnd()*3.85);
 for(const line of [han,lower])for(const [x,y,w]of curve(line,21))if(rnd()>.54){
 const s=rnd()<.5?1:-1;for(let j=0;j<3;j++)tree(x+rnd()*12-6,y+s*(w*.56+3+rnd()*8),2+rnd()*3.7)
 }
}
function box3(tri,x,y,z,w,d,h,c,cap=c){
 const a=xy(x-w,y-d,z),b=xy(x+w,y-d,z),e=xy(x+w,y+d,z),f=xy(x-w,y+d,z);
 const [g,i,j,k]=[a,b,e,f].map(([x,y])=>[x,y,z+h]);
 tri(a,b,i,c);tri(i,g,a,c);tri(b,e,j,c);tri(j,i,b,c);tri(e,f,k,c);tri(k,j,e,c);tri(f,a,g,c);tri(g,k,f,c);tri(g,i,j,cap);tri(g,j,k,cap)
}
function buildBridge(tri){
 for(const [x,y,w,d]of [[370,417,18,3.1]]){
 const co='#8e7955';
 box3(tri,x,y,0,w,d,2.6,co,'#977f5a');
 for(const sign of [-1,1]){
 const across=w>d;
 box3(tri,x+(across?0:w*sign),y+(across?d*sign:0),2.5,across?w:.36,across?.29:d,1.25,'#584a35');
 for(let i=-1;i<=1;i++)box3(tri,x+w*(across?i:sign),y+d*(across?sign:i),0,.65,.54,5,'#655338');
 }
 }
 for(let q=0;q<2;q++){
 const d=q===0?1:-1,x=539+q*15,y=q===0?505:541;
 for(let i=0;i<13;i++)box3(tri,x,y+i*d*.91,1,4,.41,1.7,'#5e4e37',i%2?'#8b7255':'#877052');
 for(let i of [0,6,12])for(let k of [-1,1])box3(tri,x+4.1*k,y+i*d*.91,0,.5,.45,4.7,'#58482e');
 }
 for(const [x,y]of [[554,515],[541,531]]){
 let tip=xy(x+10,y,1.65),rear=xy(x-10,y,1.65);
 for(let s of [-1,1]){
 const a=xy(x-6,y+2.4*s,1.55),b=xy(x+6,y+2.4*s,1.55);
 tri(tip,a,b,'#7c6242');tri(tip,rear,a,'#71533e');
 box3(tri,x,y+s*2.35,.6,6.2,.35,1.8,'#574736')
 }
 box3(tri,x-1,y,1.5,3.35,2,2.7,'#6c5136','#9b8c6d');
 }
}
function buildCountry(tri,z,mask){
 // Forest belts, villages, a northern outpost and field boundaries.
 for(let i=0;i<12500;i++){
 let x=rnd()*2380-610,y=rnd()*1460-288;
 if(z(x,y)<7||mask(x,y,1)>25||mask(x,y)>20)continue;
 canopy(tri,x,y,z(x,y)-1.8,3.0+rnd()*5.3);
 }
 for(const p of lanes)for(const [x,y] of curve(p,16))if(rnd()<.26){
 let a=x+rnd()*14-7,b=y+6+rnd()*6;
 if(mask(a,b,0)<100&&mask(a,b,1)<45)canopy(tri,a,b,z(a,b),2.6+rnd()*2.5)
 }
 function farm(x,y,r){
 const a=z(x,y)-.3,h=3*r,w=5*r,d=2.6*r;
 box3(tri,x,y,a,w,d,h,'#a99a78');
 let c=['#575952','#5c5a50','#434841','#6e634e','#575449'][Math.floor(rnd()*5)];
 const l=xy(x-w*1.21,y,a+h*1.8),m=xy(x+w*1.21,y,a+h*1.8);
 for(let k of [-1,1]){
 let b=xy(x-w*1.21,y+d*k*1.29,a+h),e=xy(x+w*1.21,y+d*k*1.29,a+h);
 tri(l,b,e,c);tri(l,e,m,c)
 }
 }
 for(const [x,y,n]of [[410,181,17],[284,446,5],[357,435,4],[220,247,7],[409,309,7],[605,404,8],[508,483,7],[760,442,5],[844,556,9],[945,444,6],[663,672,11],[430,671,12],[190,579,7],[1095,530,12],[917,141,11],[548,783,8],[1092,750,7],[965,852,13],[1011,67,7],[54,184,7],[1307,635,12],[345,969,11],[1345,877,9],[133,920,6],[-112,317,6],[633,924,12]]){
 for(let i=0;i<n;i++){
 let a=x+((i%4)-1.5)*14+rnd()*4,b=y+Math.floor(i/4)*10+rnd()*5;
 if(mask(a,b,0)>15||mask(a,b,1)>50)continue;
 farm(a,b,.75+rnd()*.52);
 if(rnd()<.55)canopy(tri,a+6,b+4,z(a+6,b+4),2.8+rnd()*2);
 }
 }
}