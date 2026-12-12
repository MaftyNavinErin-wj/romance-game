// A shared orthographic camera. y coordinates in plan are foreshortened by pitch.
// Static scenery casts shadows onto a light-space depth atlas, animated units use contact shadows.
function renderer(canvas,photo){
 const gl=canvas.getContext('webgl2',{alpha:false,antialias:true,powerPreference:'high-performance',preserveDrawingBuffer:false});
 if(!gl)return null;
 const vert=`#version 300 es
 precision highp float;
 layout(location=0)in vec3 p;layout(location=1)in vec3 n;layout(location=2)in vec3 rgb;
 uniform vec4 cam,model;uniform vec2 cs,rotation,yaw;uniform float mode,pass,kind;
 out vec3 pos,N,tint,leaf;out vec2 st;
 vec2 rot(vec2 p,vec2 r){return vec2(dot(p,vec2(r.x,-r.y)),dot(p,r.yx));}
 void main(){
 vec3 w=p;
 N=n;leaf=vec3(n.xy,step(9.,n.z));
 if(kind>0.5){
 w.xy=rot(w.xy,rotation)*vec2(1.,.72);
 w=w*model.w+model.xyz;
 N.xy=rot(n.xy,rotation);
 if(kind>2.5){w.xy+=vec2(.66,.31)*(w.z-model.z);w.z=model.z-.15;}
 }else if(mode<.5){w.z=0.;}
 if(mode>.5&&mode<1.5){if(kind<.5)w.z*=.57;else if(leaf.z>.5)w.z-=rgb.r*.43;}pos=w;tint=rgb;
 st=(w.xy+vec2(720.,320.))/vec2(2640.,1880.);
 vec2 uv=rot((w.xy-cam.xy)/vec2(1.,.72),yaw);
 vec2 ndc=vec2(uv.x,-uv.y*cs.y+w.z*cs.x)*cam.zw;
 float depth=uv.y*cs.x+w.z*cs.y;
 gl_Position=vec4(ndc,-depth/3300.,1.);
 if(pass>.5)gl_Position=vec4((w.xy+vec2(.66,.31)*w.z-vec2(600.,560.))/vec2(1290.,950.),.86-w.z/200.,1.);
 }`;
 const frag=`#version 300 es
 precision highp float;
 in vec3 pos,N,tint,leaf;in vec2 st;
 uniform sampler2D base,mask,fields,grain,leaves,aoMap;uniform highp sampler2DShadow shadows;
 uniform float mode,pass,kind,time,moving;
 out vec4 o;
 float ns(vec2 p){return texture(grain,p/256.).r;}
 float fb(vec2 p){return ns(p)*.55+ns(p*2.13)*.25+ns(p*4.23)*.15+ns(p*8.3)*.05;}
 float sun(vec3 w){
 vec2 uv=(w.xy+vec2(.66,.31)*w.z-vec2(600.,560.))/vec2(2580.,1900.)+.5;
 float ref=.93-(w.z+(kind<.5?3.1:1.06))/400.;
 float a=texture(shadows,vec3(uv,ref));
 return mix(.645,1.,a);
 }
 void main(){
 vec4 twigs=vec4(0);
 if(leaf.z>.5){
  twigs=texture(leaves,leaf.xy);twigs.rgb/=max(.34,twigs.a);
  if(twigs.a<.44)discard;
 }
 if(pass>.5){o=vec4(1);return;}
 vec2 p=pos.xy;
 vec2 tex=(p+vec2(1560.,324.))/vec2(3552.,2704.);
 if(mode>.5&&mode<1.5)tex.y-=pos.z*.46/2704.;
 vec3 painted=texture(base,tex).rgb;
 vec3 normal=normalize(N);
 vec3 light=normalize(vec3(-.66,-.431,1.));
 float diff=max(dot(normal,light),0.);
 float sh=mode<.5?1.:sun(pos);
 vec3 c;
 float rough=ns(p*1.32)-.5;
 if(kind<.5){
 vec2 m=texture(mask,st).rg;
 float water=m.r;
 if(mode<1.5){
 c=painted;
 vec3 unsharp=painted-textureLod(base,tex,1.5).rgb;
 c+=clamp(unsharp*.39,vec3(-.038),vec3(.038))*(1.-smoothstep(.0011,.0022,length(fwidth(tex))));
 c+=rough*.031;
 float lum=dot(c,vec3(.299,.587,.114));
 c=mix(vec3(lum),c,1.04);
 c*=mode<.5?1.:mix(.88+diff*.17,1.,.2)*mix(.25+.75*sh,sh,.38);
 water=smoothstep(.005,.065,c.b-c.r)*smoothstep(-.009,.043,c.b-c.g)*smoothstep(.08,.2,c.b);
 }else{
 float broad=fb(p*.008);
 float d=fb(p*.049);float mid=fb(p*.18);
 float slope=1.-normal.z;
 vec2 shift=vec2(fb(p*.007),fb(p*.013+76.))-.5; vec3 field=texture(fields,st+shift*vec2(.011,.008)).rgb;
 vec3 soil=mix(vec3(.36,.38,.235),vec3(.66,.60,.38),broad);
 c=mix(field,soil,.19);
 c=mix(c,mix(vec3(.30,.354,.218),vec3(.44,.44,.291),d),smoothstep(1.1,13.,pos.z+10.*(broad-.52)));
 float stone=smoothstep(.08,.41,slope+(d-.52)*.44+pos.z*.00054);
 vec3 rock=mix(vec3(.23,.242,.21),vec3(.61,.575,.465),smoothstep(.2,.82,d));
 c=mix(c,rock,stone);
 c*=.57+.39*broad+.32*d+.115*rough+.17*mid;
 c=mix(c,vec3(.46,.427,.30)*(.84+d*.3),smoothstep(.04,.25,m.g));
 c=mix(c,mix(vec3(.64,.544,.377),vec3(.78,.70,.52),d),smoothstep(.31,.98,m.g)*(.56+mid*.32));
 if(m.r>.05)c=mix(c,vec3(.34,.365,.237),smoothstep(.0,.45,m.r));
 c*=vec3(.475,.535,.56)+vec3(.67,.61,.50)*diff;
 c*=sh*(.98+.065*rough); c=mix(c,vec3(.285,.32,.23),smoothstep(16.,80.,pos.z)*.24);
 water=smoothstep(.39,.81,m.r+(d-.5)*.15);
 }
 if(water>.005){
 float tw=ns(p*vec2(.055,.45)+vec2(-time*.71,time*.6));
 float line=sin(p.y*2.49+p.x*.22+tw*6.+time*2.6);
 float spec=smoothstep(.57,1.,line)*smoothstep(.62,.98,tw);
 vec3 pond=mode>1.5?mix(vec3(.265,.36,.369),vec3(.30,.444,.488),m.r)*(.96+.14*rough):mix(c,vec3(.246,.39,.43),.24);
 pond+=(tw-.5)*.076+spec*vec3(.32,.302,.235);
 c=mix(c,pond,water);
 }
 vec2 oc=texture(aoMap,st).rg;
 c*=1.-oc.r*.38-(mode>1.5?oc.g*.38:0.);
 vec2 q=abs(p-vec2(478.,385.));
 c*=.83+.17*smoothstep(0.,17.,length(max(q-vec2(77.,38.),vec2(0.))));
 }else if(kind>2.5){c=vec3(.235,.225,.171);}
 else{
 float ao=kind>1.5?.96:1.;
 c=tint*(vec3(.525,.583,.65)+vec3(.63,.56,.43)*diff)*sh*ao;
 c*=1.+(ns(p*.7+vec2(pos.z*.47))-.5)*.16;
 c=mix(c,vec3(.58,.55,.445),kind<1.5?.105:.055);
 if(kind<1.5){
  float top=ns(vec2(p.x*.4,p.y*.58)+pos.z*.07);
  c*=.89+.22*top;
  c+=vec3(.04,.043,.04)*smoothstep(.21,.74,normal.z);
 }
 if(leaf.z>.5)c=twigs.rgb*(.79+.16*sh)*(.90+.10*twigs.a)+vec3(.009,.019,.018);
 }
 float cloud=fb((p+vec2(4.,1.7)*time)*.0038);
 c*=1.035-.114*smoothstep(.43,.72,cloud);
 float fog=smoothstep(285.,-270.,p.y)*.14;
 c=mix(c,vec3(.70,.73,.70),fog);
 o=vec4(c,1.);
 }`.replace('smoothstep(285.,-270.,p.y)','(1.-smoothstep(-270.,285.,p.y))');
 function shader(src,type){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s}
 const pr=gl.createProgram();
 gl.attachShader(pr,shader(vert,gl.VERTEX_SHADER));gl.attachShader(pr,shader(frag,gl.FRAGMENT_SHADER));gl.linkProgram(pr);
 if(!gl.getProgramParameter(pr,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(pr));gl.useProgram(pr);
 const l={};for(const k of ['cam','cs','model','yaw','rotation','mode','pass','time','kind'])l[k]=gl.getUniformLocation(pr,k);
 const f=(k,x)=>gl.uniform1f(l[k],x);
 function bind(i){gl.activeTexture(gl.TEXTURE0+i)}
 const masks=makeMasks(),fields=makeFields();
 function texture(i,name,obj){
 const t=gl.createTexture();bind(i);gl.bindTexture(gl.TEXTURE_2D,t);
 gl.uniform1i(gl.getUniformLocation(pr,name),i);
 if(obj){
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,obj);
 gl.generateMipmap(gl.TEXTURE_2D);
 }else{
 const g=Uint8Array.from({length:256*256},()=>rnd()*256);gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,256,256,0,gl.RED,gl.UNSIGNED_BYTE,g);
 gl.generateMipmap(gl.TEXTURE_2D);
 }
 return t;
 }
 texture(0,'base',photo);texture(1,'mask',masks.c);texture(2,'fields',fields);texture(3,'grain',null);texture(5,'leaves',leafAtlas());
 const SZ=2048;
 const depth=gl.createTexture();bind(4);gl.bindTexture(gl.TEXTURE_2D,depth);
 gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT24,SZ,SZ);
 for(const [key,v]of [[gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE],[gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL],[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,key,v);
 gl.uniform1i(gl.getUniformLocation(pr,'shadows'),4);
 const frame=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,frame);
 gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,depth,0);
 gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
 if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Shadow target unavailable');
 gl.bindFramebuffer(gl.FRAMEBUFFER,null);
 function mesh(data,indices){
 const vao=gl.createVertexArray();gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
 gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);
 for(let a=0;a<3;a++){gl.vertexAttribPointer(a,3,gl.FLOAT,false,36,a*12);gl.enableVertexAttribArray(a)}
 if(indices){gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint32Array(indices),gl.STATIC_DRAW)}
 return {vao,count:indices?indices.length:data.length/9,index:!!indices};
 }
 function height(x,y){return relief(x,y)*(1-ramp(0,140,masks.lookup(x,y)))}
 function landscape(){
 const step=8,w=DX/step,h=DY/step,idx=[],v=[],z=[];
 for(let j=0;j<=h;j++)for(let i=0;i<=w;i++)z.push(height(X0+i*step,Y0+j*step));
 for(let j=0;j<=h;j++)for(let i=0;i<=w;i++){
 const k=j*(w+1)+i,b=k+w+1;
 v.push(X0+i*step,Y0+j*step,z[k],((z[k-1]||0)-(z[k+1]||0))/16,((z[k-w-1]||0)-(z[b]||0))*pitch/16,1,1,1,1);
 if(i<w&&j<h)idx.push(k,k+1,b,b,k+1,b+1);
 }return mesh(v,idx);
 }
 function model(make){
 const data=[],colors=new Map();
 function tri(a,b,c,s){
 if(a.length===5){
 const root=Math.min(a[2],b[2],c[2]);
 for(const p of [a,b,c])data.push(p[0],p[1],p[2],p[3],p[4],10,root,1,1);return
 }
 let col=colors.get(s);
 if(!col){let v=parseInt(s.substring(1),16);col=[(v>>16)/255,(v>>8&255)/255,(v&255)/255];colors.set(s,col)}
 const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],ex=c[0]-a[0],ey=c[1]-a[1],ez=c[2]-a[2];
 let x=dy*ez-dz*ey,y=dz*ex-dx*ez,z=dx*ey-dy*ex;
 let k=Math.hypot(x,y,z)||1;if(z<-.0000001)k=-k;x/=k;y/=k;z/=k;
 for(const p of [a,b,c])data.push(p[0],p[1],p[2],x,y,z,col[0],col[1],col[2])
 }
 make(tri);return mesh(data)
 }
 const land=landscape(),fort=model(buildFort);
 const columns=[];
 for(const a of tracks){let k=a.color+a.horse;if(!columns[k])columns[k]=[0,1].map(t=>model(tri=>buildColumn(tri,!!a.horse,a.color,t)));a.g=columns[k]}
 const grove=model(tri=>buildGrove(tri,height,masks.lookup));
 const split=footprints.length;
 const extra=model(tri=>buildCountry(tri,height,masks.lookup));
 const shade=surface(DX,DY),shc=shade.getContext('2d');
 shc.fillStyle='#000';shc.fillRect(0,0,DX,DY);
 const pen=surface(40,40),penCtx=pen.getContext('2d');
 shc.globalCompositeOperation='lighter';
 for(const [start,end,co] of [[0,split,'#f00000'],[split,footprints.length,'#00f000']]){
  penCtx.clearRect(0,0,40,40);
  const g=penCtx.createRadialGradient(20,20,0,20,20,20);
  g.addColorStop(0,co+'d9');g.addColorStop(.45,co+'7b');g.addColorStop(1,co+'00');penCtx.fillStyle=g;penCtx.fillRect(0,0,40,40);
  for(let i=start;i<end;i++){const [x,y,r]=footprints[i];shc.drawImage(pen,x-X0-1.15*r,y-Y0-.98*r,r*3.65,r*2.55)}
 }
 texture(6,'aoMap',shade);
 const stone=model(tri=>buildBridge(tri));
 gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
 function draw(obj,kind,x=0,y=0,z=0,scale=1,angle=0){
 f('kind',kind);gl.uniform4f(l.model,x,y,z,scale);gl.uniform2f(l.rotation,Math.cos(angle),Math.sin(angle));gl.bindVertexArray(obj.vao);
 if(obj.index)gl.drawElements(gl.TRIANGLES,obj.count,gl.UNSIGNED_INT,0);else gl.drawArrays(gl.TRIANGLES,0,obj.count);
 }
 let prev=-1;
 function scenery(m){
 draw(land,0);
 if(m===0)return;
 draw(fort,1,478,385,.35,8.38,-.075);
 draw(grove,1);draw(stone,1);
 if(m===2)draw(extra,1);
 }
 return function paint(v,m,clock,units,cut){
 const {cx,cy,w,h,zoom,el,az}=v;
 f('mode',m);f('time',clock);
 gl.uniform4f(l.cam,cx,cy,zoom*2/w,zoom*2/h);gl.uniform2f(l.cs,Math.cos(el),Math.sin(el));gl.uniform2f(l.yaw,Math.cos(az),Math.sin(az));
 if(prev!==m&&m!==0){
 gl.disable(gl.SCISSOR_TEST);
 gl.bindFramebuffer(gl.FRAMEBUFFER,frame);bind(4);gl.bindTexture(gl.TEXTURE_2D,null);
 gl.viewport(0,0,SZ,SZ);f('pass',1);
 gl.clear(gl.DEPTH_BUFFER_BIT);scenery(m);gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.bindTexture(gl.TEXTURE_2D,depth);prev=m;
 }
 f('pass',0);gl.viewport(0,0,canvas.width,canvas.height);
 if(cut){gl.enable(gl.SCISSOR_TEST);gl.scissor(0,0,Math.round(canvas.width*cut),canvas.height)}else gl.disable(gl.SCISSOR_TEST);
 gl.clearColor(.35,.385,.31,1);gl.clear(gl.DEPTH_BUFFER_BIT|gl.COLOR_BUFFER_BIT);
 scenery(m);
 if(m>0)for(const [i,p]of units.entries()){
 const x=p.x,y=p.y,z=height(x,y)*(m===1?.57:1)+.75;
 const obj=tracks[i].g[(Math.floor(clock*4)+i)%2];
 draw(obj,3,x,y,z,11.5,p.angle);draw(obj,2,x,y,z,11.5,p.angle)
 }
 gl.disable(gl.SCISSOR_TEST);
 }
}