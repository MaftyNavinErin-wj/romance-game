// Local plane in design pixels. The master painting places Xiangyang at (478,385).
const X0=-720,Y0=-320,DX=2640,DY=1880,city=[478,385],pitch=.72;
const clamp=(x,l,h)=>Math.min(h,Math.max(l,x)),mix=(a,b,x)=>a+(b-a)*x;
function ramp(a,b,x){const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)}
let seed=7889;
function rnd(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
function noise(x,y){
 const i=Math.floor(x),j=Math.floor(y),u=ramp(0,1,x-i),v=ramp(0,1,y-j);
 function h(a,b){let t=Math.imul(a,374761393)+Math.imul(b,668265263);t=Math.imul(t^(t>>>13),1274126177);return ((t^t>>>16)>>>0)/4294967296}
 return mix(mix(h(i,j),h(i+1,j),u),mix(h(i,j+1),h(i+1,j+1),u),v);
}
const peaks=[// cx, cy, radius x,y, elevation, shear
 [-379,-115,352,268,173,-.45],[85,-70,210,119,84,-.27],[339,57,148,94,76,-.17],[253,107,79,57,48,-.26],
 [-237,678,200,270,107,-.45],[-30,580,134,107,32,-.45],[145,630,74,63,34,-.5],
 [532,311,93,57,30,-.15],[632,319,73,54,16,0],[849,351,74,44,31,-.38],
 [993,285,178,134,72,-.6],[1114,399,174,118,98,-.43],[1266,206,193,166,145,-.45],
 [1487,168,170,158,179,-.6],[1545,442,168,116,84,-.4],[1007,64,107,69,32,-.4],[764,-197,170,124,91,0],
 [832,1050,177,104,65,-.4],[198,1205,371,150,130,.23],[1500,1015,227,200,121,-.4]];
function relief(x,y){
 const u=x+(noise(x/95,y/72)-.5)*56,v=y+(noise(y/83+10,x/77)-.5)*35;
 let z=0;
 for(const [x0,y0,a,b,h,k] of peaks){
 const p=(u-x0)/a,q=(v-y0-(u-x0)*k)/b,d=p*p+q*q;
 if(d<3)z+=h*(Math.exp(-2*d)-.00247875);
 }
 const land=(noise(x/54,y/42)-.5)*.51+(noise(x/20,y/19)-.5)*.21+(noise(x/9,y/7)-.5)*.072;
 const pad=ramp(1,1.5,Math.max(Math.abs(x-city[0])/97,Math.abs(y-city[1])/49));
 return Math.max(0,z*(1+land)+2.6*noise(x/49,y/34))*pad;
}
const han=[[-725,210,24],[-524,222,21],[-372,250,18],[-236,265,18],[-139,280,18],[-65,291,17],[8,285,14],[71,288,13],[126,307,11],[190,329,12],[260,347,13],[322,373,14],[365,412,15],[389,448,19],[426,481,20],[488,511,27],[558,523,37],[605,523,38],[661,542,29],[710,568,18],[745,617,19],[814,676,19],[854,730,22],[884,781,21],[926,830,23],[946,861,20],[984,894,24],[1025,955,28],[1035,1025,24],[1042,1125,26],[1044,1264,26]];
const lower=[[-740,675,35],[-451,760,52],[-206,803,17],[-81,790,20],[4,747,32],[140,782,60],[265,823,79],[358,889,70],[432,964,61],[485,997,54],[582,1024,52],[690,1039,43],[781,1026,40],[888,1042,52],[1034,1065,48],[1284,1027,33],[1568,1099,70],[1960,1102,74]];
const lanes=[
 [[-370,412],[-130,403],[13,425],[122,401],[200,435],[292,410],[343,417],[372,420],[403,408],[476,403]],
 [[476,403],[477,464],[488,488],[527,500],[554,527],[554,644],[560,757],[613,809],[629,924]],
 [[478,362],[411,307],[432,253],[411,178],[376,131],[435,77],[515,43],[583,-88]],
 [[540,384],[636,391],[722,399],[765,436],[822,426],[948,441],[1034,503],[1107,520],[1234,547],[1443,548]],
 [[432,253],[331,225],[263,220],[206,228],[87,252],[-40,261]],
 [[631,386],[690,353],[801,337],[930,386],[979,393],[1004,436]],
 [[554,684],[462,691],[390,678],[272,701],[214,743]],
 [[554,684],[654,675],[764,702],[862,696],[1000,655],[1173,632],[1283,590]],
 [[1174,632],[1114,733],[1025,757],[954,831],[909,892]],
 [[483,473],[576,469],[678,477],[751,433]],
 [[0,607],[114,581],[232,574],[310,523],[388,504],[483,473]],
 [[653,673],[644,600],[684,562],[760,527],[841,554],[961,581],[1095,579]],
 [[179,444],[229,493],[232,574],[322,601],[384,678]],
 [[634,389],[645,316],[707,260],[807,227],[857,154],[1017,121]],
 [[411,178],[594,154],[732,169],[857,154],[890,60],[1037,-44]],
 [[1234,547],[1277,637],[1285,729],[1273,811],[1228,881]],
 [[554,644],[489,609],[434,572],[423,516],[428,477]],
 [[765,437],[722,480],[675,526],[643,565],[554,590]],
 [[-136,-96],[-55,46],[51,167],[98,235],[147,309],[201,436]]
];
function curve(points,n=9){
 let out=[points[0]];
 for(let i=0;i<points.length-1;i++){
 const a=points[Math.max(0,i-1)],b=points[i],c=points[i+1],d=points[Math.min(points.length-1,i+2)];
 for(let j=1;j<=n;j++){let t=j/n;out.push(b.map((v,h)=>v+.5*t*((c[h]-a[h])+t*((2*a[h]-5*v+4*c[h]-d[h])+t*(3*(v-c[h])+d[h]-a[h])))))}
 }return out;
}
const tracks=[
 {name:'文聘',sign:'文',color:'#254f69',horse:true,path:[[482,442],[477,461],[487,481],[514,495],[552,504]]},
 {name:'蔡瑁',sign:'蔡',color:'#254f69',path:[[888,435],[833,425],[770,435],[720,401],[646,392],[578,385]]},
 {name:'黄祖',sign:'黄',color:'#254f69',path:[[12,425],[123,402],[205,435],[296,411],[345,417],[390,413]]},
 {name:'孙坚',sign:'孙',color:'#973d2c',horse:true,path:[[557,720],[554,704],[553,685],[553,615],[555,563]]},
 {name:'程普',sign:'程',color:'#973d2c',path:[[231,573],[319,601],[385,677],[452,690],[509,689]]},
 {name:'韩当',sign:'韩',color:'#973d2c',path:[[1057,652],[977,668],[864,697],[763,704],[657,675]]}
];
for(const a of tracks){
 a.line=curve(a.path);let len=0;
 a.steps=a.line.map(([x,y],i)=>{if(i)len+=Math.hypot(x-a.line[i-1][0],y-a.line[i-1][1]);return len});
}
function position(a,t){
 let d=t*a.steps.at(-1),i=1;while(i<a.line.length-1&&a.steps[i]<d)i++;
 let p=a.line[i-1],q=a.line[i],v=(d-a.steps[i-1])/(a.steps[i]-a.steps[i-1]);
 return {x:mix(p[0],q[0],v),y:mix(p[1],q[1],v),angle:Math.atan2(p[0]-q[0],(q[1]-p[1])/pitch)}
}
function surface(w,h){let c=document.createElement('canvas');c.width=w;c.height=h;return c}
function makeMasks(){
 const c=surface(DX,DY),ctx=c.getContext('2d');ctx.translate(-X0,-Y0);ctx.fillStyle='black';ctx.fillRect(X0,Y0,DX,DY);ctx.lineCap=ctx.lineJoin='round';
 function ribbon(path,k,color){
 let ar=curve(path,7);ctx.strokeStyle=color;
 for(let i=1;i<ar.length;i++){let p=ar[i-1],q=ar[i];ctx.lineWidth=k*(p[2]||1);ctx.beginPath();ctx.moveTo(...p);ctx.lineTo(...q);ctx.stroke()}
 }
 for(const water of [han,lower]){ribbon(water,1.3,'#350000');ribbon(water,1.09,'#8a0000');ribbon(water,1,'#f90000')}

 ctx.globalCompositeOperation='lighten';
 for(const [i,p]of lanes.entries()){ribbon(p,i<4?8:5,'#004000');ribbon(p,i<4?4.6:2.5,'#00fa00')}
 const mask=ctx.getImageData(0,0,DX,DY).data;
 const lookup=(x,y,k=0)=>mask[4*((Math.floor(y)-Y0)*DX+Math.floor(x)-X0)+k]||0;
 return {c,lookup}
}
function makeFields(){
 const c=surface(DX,DY),ctx=c.getContext('2d');ctx.translate(-X0,-Y0);
 ctx.fillStyle='#828359';ctx.fillRect(X0,Y0,DX,DY);
 const colors=['#9b9c70','#93966a','#9fa079','#a7996d','#939767','#869266','#889669','#818b62','#9b9466','#839368','#a49672','#878856','#859477','#a7a278','#9d9e73'];
 const node=(i,j)=>[i*66+Math.sin(j*.38+i*.12)*44+noise(i*2.7,j*3.4)*23,j*33+Math.sin(i*.48+j*.14)*28+noise(i,j)*13];
 for(let j=-13;j<51;j++)for(let i=-14;i<31;i++){
 let vs=[node(i,j),node(i+1,j),node(i+1,j+1),node(i,j+1)],c=colors[Math.floor(rnd()*colors.length)];
 ctx.beginPath();for(const v of vs)ctx.lineTo(...v);ctx.closePath();ctx.fillStyle=c;ctx.fill();
 ctx.save();ctx.clip();ctx.translate(...vs[0]);ctx.rotate(Math.atan2(vs[1][1]-vs[0][1],vs[1][0]-vs[0][0])+(rnd()>.74?Math.PI/2:0));
 ctx.fillStyle='rgba(48,49,31,.13)';for(let y=-104;y<105;y+=2.4)ctx.fillRect(-110,y,220,.8);
 ctx.restore();ctx.strokeStyle='#474c3988';ctx.lineWidth=1.25;ctx.stroke();ctx.translate(0,1);ctx.beginPath();ctx.moveTo(...vs[0]);ctx.lineTo(...vs[1]);ctx.strokeStyle='#f4d99c60';ctx.lineWidth=.9;ctx.stroke();ctx.translate(0,-1);
 }
 return c;
}