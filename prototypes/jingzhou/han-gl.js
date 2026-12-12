// A shared orthographic camera. y coordinates in plan are foreshortened by pitch.
// Static scenery casts shadows onto a light-space depth atlas, animated units use contact shadows.
function renderer(canvas,photo){
 const gl=canvas.getContext('webgl2',{alpha:false,antialias:true,powerPreference:'high-performance',preserveDrawingBuffer:false});
 if(!gl)return null;
 const vert=`#version 300 es
 precision highp float;
 layout(location=0)in vec3 p;layout(location=1)in vec3 n;layout(location=2)in vec3 rgb;
 uniform vec4 cam,model;uniform vec2 cs,rotation,yaw;uniform float mode,pass,kind,wind;
 out vec3 pos,N,tint,leaf;out vec2 st;
 vec2 rot(vec2 p,vec2 r){return vec2(dot(p,vec2(r.x,-r.y)),dot(p,r.yx));}
 void main(){
 vec3 w=p;
 N=n;leaf=vec3(n.xy,step(9.,n.z));
 if(kind>0.5){
 w.xy=rot(w.xy,rotation)*vec2(1.,.72);
 w=w*model.w+model.xyz;
 N.xy=rot(n.xy,rotation);
 if(kind>2.5&&kind<3.5){w.xy+=vec2(.66,.31)*(w.z-model.z);w.z=model.z-.15;}
 }else if(mode<.5){w.z=0.;}
 if(mode>.5&&mode<1.5){if(kind<.5)w.z*=.57;else if(leaf.z>.5)w.z-=rgb.r*.43;}
 if(mode>3.5&&kind>.5&&kind<1.5&&pass<.5){
  if(leaf.z>.5){
   float ht=max(0.,w.z-rgb.r);
   float sweep=sin(w.x*.036+w.y*.07-wind*.96);
   float gust=.61+.39*sin(w.x*.011+w.y*.005-wind*.58);
   w.x+=ht*(.023*sweep+.013*sin(w.y*.21-wind*2.05)+.027)*gust;
   w.z+=ht*.008*sweep;
  }else{
   // Rock the hull, cover and rails together, leaving the pier fixed.
   vec2 ship=w.y<523.?vec2(554.,515.):vec2(541.,531.);
   vec2 d=w.xy-ship;
   if(abs(d.x)<10.2&&abs(d.y)<2.7){
    float t=wind*1.42+ship.y;
    w.z+=.24*sin(t)+.025*d.x*cos(t*.74)+.037*d.y*sin(t*1.1);
    w.xy+=vec2(.39*cos(t*.53),.21*sin(t*.76));
   }
  }
 }
 if(kind>3.5){
  w.x+=n.y*n.y*4.*sin(wind*.65+rgb.r);
  w.y-=n.y*6.;
 }
 pos=w;tint=rgb;
 st=(w.xy+vec2(720.,320.))/vec2(2640.,1880.);
 vec2 uv=rot((w.xy-cam.xy)/vec2(1.,.72),yaw);
 vec2 ndc=vec2(uv.x,-uv.y*cs.y+w.z*cs.x)*cam.zw;
 float depth=uv.y*cs.x+w.z*cs.y;
 gl_Position=vec4(ndc,-depth/3300.,1.);
 if(pass>.5)gl_Position=vec4((w.xy+vec2(.66,.31)*w.z-vec2(600.,560.))/vec2(1290.,950.),.86-w.z/200.,1.);
 if(pass>1.5){
  vec2 q=w.xy+w.z*(cs.x/cs.y)*yaw.yx*vec2(1.,.72);
  gl_Position=vec4((q-vec2(600.,620.))/vec2(1320.,940.),clamp(w.z*.004,-.96,.96),1.);
 }
 }`;
 const frag=`#version 300 es
 precision highp float;
 in vec3 pos,N,tint,leaf;in vec2 st;
 uniform sampler2D base,mask,fields,grain,leaves,aoMap;uniform highp sampler2DShadow shadows;
 uniform float mode,pass,kind,time,wind;
 uniform sampler2D mirrorMap,shadeE,forestE;
 out vec4 o;
 float ns(vec2 p){return texture(grain,p/256.).r;}
 float fb(vec2 p){return ns(p)*.55+ns(p*2.13)*.25+ns(p*4.23)*.15+ns(p*8.3)*.05;}
 float sun(vec3 w){
 vec2 uv=(w.xy+vec2(.66,.31)*w.z-vec2(600.,560.))/vec2(2580.,1900.)+.5;
 float ref=.93-(w.z+(kind<.5?3.1:1.06))/400.;
 float a=texture(shadows,vec3(uv,ref));
 if(mode>3.5&&kind<.5){
   vec2 s=vec2(.00049,0.);
   a=.36*a+.16*(texture(shadows,vec3(uv+s,ref))+texture(shadows,vec3(uv-s,ref))+texture(shadows,vec3(uv+s.yx,ref))+texture(shadows,vec3(uv-s.yx,ref)));
 }
 return mix(.645,1.,a);
 }

// Refined surface materials are evaluated in world space, including the crags.
uniform sampler2D delta,plots,foliage,detail;
float nn(vec2 u){return texture(detail,(u+.5)/256.).r;}
float strata(vec2 u){
 vec2 v=mat2(.83,-.55,.55,.83)*u;
 return nn(u)*.48+nn(v*2.17)*.265+nn(u*4.61)*.15+nn(v*9.4)*.075+nn(u*19.31)*.03;
}
float fold(vec2 p){return 1.-abs(2.*nn(p)-1.);}

// Thin cloud shadows in world space, warm breaks in the cloud, cooler ravines.
vec3 morning(vec3 c, vec3 w, float sh, vec3 normal){
 vec2 p=w.xy;
 vec2 cloudUV=(p-vec2(6.4,2.1)*wind)*vec2(.0031,.0044);
 float sky=strata(cloudUV+vec2(.31,3.8));
 float light=smoothstep(.31,.665,sky);
 float diffuse=clamp(dot(normal,normalize(vec3(-.66,-.43,1.))),0.,1.);
 float lit=kind<.5?diffuse:(leaf.z>.5?.85:.54+.4*diffuse);
 c*=mix(vec3(.797,.853,.904),vec3(1.119,1.082,1.004),light);
 c+=vec3(.049,.036,.016)*lit*sh*(.49+.51*light);
 c*=mix(vec3(.83,.94,1.),vec3(1.),smoothstep(.65,.99,sh));
 float l=dot(c,vec3(.27,.61,.12));
 c=mix(vec3(l),c,.841);
 c=(c-.39)*1.08+.39;
 c+=vec3(.024,.041,.058)*(1.-smoothstep(.065,.39,l));
 float farBank=1.-smoothstep(-77.,423.,p.y-.25*w.z);
 float distanceFog=.012+.208*farBank;
 vec2 curl=vec2(p.x*.008,p.y*.024)+vec2(-.026,.0017)*wind;
 float fibers=strata(curl+2.16*sky);
 float valley=1.-smoothstep(7.,67.,w.z);
 float ribbon=smoothstep(.33,.69,fibers)*valley;
 float vapor=ribbon*(.038+.203*farBank+.079*smoothstep(815.,1080.,p.x));
 vec3 air=mix(vec3(.547,.633,.682),vec3(.852,.831,.728),.56*light+.2);
 c-=max(c-.58,vec3(0.))*.29;
 return mix(c,air,clamp(distanceFog+vapor,0.,.46));
}

vec3 province(vec2 p,vec3 N,float sh){
 vec3 n=normalize(N);
 float h=pos.z;
 float sunlit=dot(n,normalize(vec3(-.66,-.43,1.)));
 float slope=1.-n.z;
 vec2 wav=vec2(strata(p*.0087),strata(p*.011+97.))-.5;
 float broad=strata(p*.0053),brush=strata(p*vec2(.084,.143)),grain=nn(p*1.39)-.5;
 float tuft=strata(p*.030+wav*.68);
 vec2 jitter=vec2(nn(p*.34),nn(p*.24+51.))-.5;
 vec2 uv=st+(wav*vec2(32.,19.)+jitter*.46)/vec2(2640.,1880.);
 vec3 field=texture(plots,uv).rgb;
 vec3 furrow=field-textureLod(plots,uv,2.1).rgb;
 field+=clamp(furrow*.27,vec3(-.041),vec3(.046));
 vec3 grass=mix(vec3(.294,.339,.212),vec3(.586,.558,.391),smoothstep(.19,.87,broad+.37*(tuft-.5)));
 vec3 route=mode>3.5?texture(shadeE,st+jitter*.00053).rgb:texture(delta,st+jitter*.00049).rgb;
 float ao=route.r;
 float wet=route.b;
 float ditch=smoothstep(.01,.47,wet);
 float plains=1.-smoothstep(2.,9.,h+10.*(broad-.52)+4.*(brush-.5));
 float tillage=smoothstep(.22,.506,tuft*.42+broad*.58)*plains;
 float district=strata(p*.0029+51.);
 field*=mix(vec3(.828,.916,.94),vec3(1.043,.971,.942),smoothstep(.23,.73,district));
 vec3 c=mix(grass,field,tillage*(1.-ditch));
 vec2 rows=vec2(p.x*.092,p.y*.662+p.x*.112);
 float blades2=nn(p*vec2(.92,1.51)+jitter*1.28);
 float tufted=strata(p*vec2(.124,.188));
 c*=.863+.19*tufted+.085*blades2;
 c+=(nn(rows+wav*10.)-.5)*.045*tillage;
 float blades=nn(p*vec2(1.63,2.12)+wav*2.5);
 c*=.724+.29*tuft+.18*brush+.18*grain+.116*blades;
 c*=vec3(.934,.975,1.011);
 c+=vec3(.033,.027,.021)*smoothstep(.48,.6,blades)*smoothstep(.46,.63,brush);
 c=mix(c,vec3(.216,.284,.183)*(.58+tuft*.76+brush*.38),max(ditch*.81,smoothstep(.02,.77,ao+(brush-.5)*.094)*.91));
 // Moss traces concave ground. Sharp exposed planes pick up broken mineral bands.
 vec2 f=vec2(p.x+p.y*.37,p.y*.82-h*.8);
 vec2 stoneUV=vec2(f.x*.058,(f.y+f.x*.29)*.128)+wav*.91+jitter*.09;
 float bands=fold(stoneUV)*.51+fold(stoneUV*2.4)*.28+fold(stoneUV*4.66)*.14+fold(stoneUV*9.4)*.07;
 float mineral=strata(stoneUV*.43);
 float mass=smoothstep(2.,19.,h+5.*(tuft-.44));
 float rock=smoothstep(.041,.37,slope+(mineral-.57)*.39+(bands-.5)*.13+.00091*h);
 vec3 moss=mix(vec3(.149,.206,.154),vec3(.47,.48,.316),smoothstep(.27,.74,tuft*.6+broad*.4));
 vec3 limestone=mix(vec3(.26,.302,.261),vec3(.622,.594,.483),smoothstep(.11,.96,mineral*.61+bands*.39));
 float fracture=fold(stoneUV*7.6+jitter*.21);
 limestone*=.51+.51*bands+.19*brush+.22*grain+.28*fracture;
 vec3 crag=mix(moss*(.74+.28*brush+.18*bands+.2*grain),limestone,rock);
 c=mix(c,crag,mass);
 c*=1.+mass*(.27*(blades2-.5)+.17*(brush-.5));
 float path=clamp(route.g+(brush-.5)*.31+grain*.18,0.,1.);
  if(mode>3.5)path*=1.-smoothstep(.14,.62,slope);
 float track=smoothstep(.26,.83,path);
 c=mix(c,vec3(.345,.325,.226),.43*smoothstep(.05,.37,path));
 c=mix(c,mix(vec3(.511,.467,.363),vec3(.889,.801,.61),tuft*.8+.2*brush)*(.96+.29*grain),track*.76);
 float wheel=smoothstep(.61,.72,path)*(1.-smoothstep(.72,.87,path));
 c*=1.+.061*wheel-.117*smoothstep(.79,.96,path);
 c*=1.-.081*smoothstep(.11,.26,path)*(1.-smoothstep(.26,.45,path));
 if(mode>3.5){
  float grassBlade=nn(p*vec2(1.25,1.88)+jitter*.7);
  float marl=nn(p*vec2(.53,.48))*.6+brush*.4;
  float shoulder=smoothstep(.05,.25,path)*(1.-smoothstep(.28,.55,path));
  c=mix(c,vec3(.294,.345,.223)*(.69+.54*marl+.24*grassBlade),shoulder*.49);
  c+=vec3(.045,.039,.023)*smoothstep(.47,.81,path)*(.48+.43*grassBlade);
  float glade=smoothstep(.012,.075,mass);
  c=mix(c,vec3(.266,.339,.248)*(.61+.76*tuft+.38*blades),.22*glade*(1.-rock));
  c*=1.+mass*(.095*(fracture-.53)+.09*(marl-.5));
  c=mix(c,c*.785+vec3(.062,.084,.078),mass*rock);
  c+=vec3(.026,.021,.013)*(1.-smoothstep(.19,.64,tuft))*(1.-mass);
 }
 float bank=wet+(brush-.5)*.127+(tuft-.5)*.08+grain*.048;
 c=mix(c,vec3(.591,.531,.402)*(.5+.58*tuft+.49*brush+.28*grain),smoothstep(.265,.45,bank));
 float rim=smoothstep(.413,.501,bank);
 c=mix(c,vec3(.22,.251,.205)*(.64+.76*brush),rim);
 float daylight=clamp(.1+sunlit,0.,1.);
 c*=mix(vec3(.565,.605,.633),vec3(1.106,1.078,1.021),daylight);
 c*=mix(vec3(.71,.782,.81),vec3(1.),smoothstep(.64,1.,sh));
 c*=1.-ao*.255;
 float clod=nn(p*vec2(2.41,2.52));
 c+=(clod-.5)*.052;
 float rut=smoothstep(.022,.101,abs(furrow.r));
 c+=rut*.046*sign(furrow.r)*tillage*(1.-path);
 float river=smoothstep(.446,.527,bank);
 if(river>.001){
  float b=nn(p*vec2(.14,1.25)+vec2(-time*.34,time*.17));
  float w=nn(p*vec2(.237,1.59)+vec2(-time*.43,.001));
  float glint=smoothstep(.705,.966,w*.46+b*.54);
  vec3 deep=mix(vec3(.243,.336,.355),vec3(.452,.529,.592),smoothstep(.27,.78,tuft*.39+broad*.61));
  float shade=texture(delta,st-vec2(.0008,.0045+.001*b)).r;
  vec3 shallow=mix(vec3(.381,.412,.34),vec3(.283,.399,.41),b);
  vec3 water=mix(shallow,deep,smoothstep(.48,.826,bank));
  water+=vec3(.145,.136,.122)*(b-.5)+(w-.5)*.074+grain*.043+vec3(.289,.276,.242)*glint;
  water+=vec3(.23,.21,.153)*(1.-smoothstep(.48,.56,bank))*(.45+brush);
  water*=1.-shade*.38;
    if(mode>3.5){
   // Distortion follows the water, while the quays and the trees reflect at their world positions.
   float wave=nn(p*vec2(.24,1.09)+vec2(-wind*.91,wind*.32))-.5;
   float runner=nn(p*vec2(.29,2.8)+vec2(-wind*.41,-wind*.52))-.5;
   vec2 offset=vec2(1.53*wave+.39*runner,2.7*wave+runner+.48*sin(p.y*1.81+wind*.82));
   vec4 mirrored=texture(mirrorMap,st+offset/vec2(2640.,1880.));
   float curl=sin(p.y*3.17+wave*6.7+wind*.65+p.x*.12);
   float glimmer=smoothstep(.67,.99,curl)*smoothstep(.45,.82,b*.54+w*.46)*smoothstep(.18,.68,tuft);
   vec3 channel=mix(vec3(.192,.325,.329),vec3(.389,.524,.612),tuft*.58+broad*.42);
   vec3 reflected=mirrored.rgb/max(.02,mirrored.a);
   water=mix(water,channel+wave*.067+runner*.04,smoothstep(.5,.84,bank)*.50);
   water=mix(water,reflected*vec3(.68,.77,.8)+vec3(.057,.104,.139),mirrored.a*.66);
   water+=vec3(.365,.345,.249)*glimmer;
   water+=.073*(1.-smoothstep(.48,.61,bank))*smoothstep(.26,.6,w);
  }
  float nearBoat=min(length((p-vec2(555.,516.))*vec2(.35,1.)),length((p-vec2(542.,532.))*vec2(.35,1.)));
  water*=.63+.37*smoothstep(1.,5.,nearBoat);
  c=mix(c,water*mix(.52,1.,sh),river);
 }
 vec2 q=abs(p-vec2(478.,385.));
 float dist=length(max(q-vec2(76.,37.),vec2(0.)));
 c*=.71+.29*smoothstep(0.,21.,dist);
 return c;
}
 void main(){
 if(kind>3.5){
  vec2 uv=leaf.xy;
  float t=uv.y;
  float phase=tint.r*.41+wind*.58;
  float billow=nn(vec2(uv.x*3.+phase,t*4.-wind*.35));
  float stream=.18+.22*t+.28*t*t+.065*sin(t*9.-phase)+.105*(billow-.5);
  float width=.052+.24*t;
  float mist=1.-smoothstep(.0,width,abs(uv.x-stream));
  float fade=smoothstep(0.,.12,t)*(1.-smoothstep(.18,1.,t));
  o=vec4(.88,.851,.79,mist*fade*(.145+.29*billow));
  return;
 }
 vec4 twigs=vec4(0);
 if(leaf.z>.5){
  twigs=mode>3.5?texture(forestE,leaf.xy):mode>2.5?texture(foliage,leaf.xy):texture(leaves,leaf.xy);twigs.rgb/=mode>2.5?max(.34,twigs.a*.93+.07):max(.34,twigs.a);
  if(twigs.a<(mode>2.5?.295:.44))discard;
 }
 if(pass>1.5){o=vec4(leaf.z>.5?twigs.rgb:tint,1.);return;}
 if(pass>.5){o=vec4(1);return;}
 vec2 p=pos.xy;
 vec2 tex=(p+vec2(1560.,324.))/vec2(3552.,2704.);
 if(mode>.5&&mode<1.5)tex.y-=pos.z*.46/2704.;
 vec3 painted=mode<1.5?texture(base,tex).rgb:vec3(0);
 vec3 normal=normalize(N);
 vec3 light=normalize(vec3(-.66,-.431,1.));
 float diff=max(dot(normal,light),0.);
 float sh=mode<.5?1.:sun(pos);
 vec3 c;
 float rough=ns(p*1.32)-.5;
 if(kind<.5&&mode>2.5)c=province(p,normal,sh);
 else if(kind<.5){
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
 if(mode>2.5&&kind>.5&&kind<1.5){
  if(leaf.z>.5){
   float bright=nn(p*.078);
   c*=vec3(.886,.936,.915)*(.82+.235*bright);
   c+=vec3(.009,.019,.026);
  }else{
   vec2 wall=vec2(dot(p,vec2(1.,1.35)),pos.z);
   float side=1.-smoothstep(.04,.45,normal.z);
   float facet=nn(wall*.67);
   float courses=abs(fract(wall.y*.74)-.5);
   float blocks=abs(fract(wall.x*.24+.5*mod(floor(wall.y*.74),2.))-.5);
   float mortar=kind>1.16?0.:smoothstep(.39,.5,max(courses,blocks));
   c*=.94+.12*facet-side*mortar*.17;
   c+=vec3(.027,.023,.012)*smoothstep(.28,.6,normal.z);
   c*=.91+.09*smoothstep(0.,7.,pos.z);
  }
 }
 if(mode>3.5){
  if(kind>1.16&&kind<1.4){
   vec2 stone=vec2(p.x*.54+p.y*.14,pos.z*1.16+p.y*.21);
   float mineral=strata(stone*.27);
   float seam=fold(stone*vec2(.26,.76)+mineral);
   c*=.66+.49*mineral+.19*seam;
   c+=vec3(.045,.043,.029)*smoothstep(.33,.81,normal.z);
  }
  if(leaf.z>.5){
   float groveShade=strata(p*.018);
   c*=vec3(.903,.941,.975)*(.769+.37*groveShade+.17*(sh-.58));
  }
  o=vec4(morning(c,pos,sh,normal),1.);
  return;
 }
 float cloud=fb((p+vec2(4.,1.7)*time)*.0038);
 c*=1.035-.114*smoothstep(.43,.72,cloud);
 float fog=smoothstep(285.,-270.,p.y)*.14;
 c=mix(c,vec3(.70,.73,.70),fog);
 if(mode>2.5){
  float luma=dot(c,vec3(.28,.58,.14));
  c=mix(vec3(luma),c,.832);
  c=(c-.39)*1.054+.39;
  c+=vec3(.023,.029,.038)*(1.-smoothstep(.08,.52,luma));
  c=mix(c,vec3(.663,.728,.756),.113*(1.-smoothstep(8.,501.,p.y+pos.z*.3)));
 }
 o=vec4(c,1.);
 }`.replace('smoothstep(285.,-270.,p.y)','(1.-smoothstep(-270.,285.,p.y))');
 function shader(src,type){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s}
 const pr=gl.createProgram();
 gl.attachShader(pr,shader(vert,gl.VERTEX_SHADER));gl.attachShader(pr,shader(frag,gl.FRAGMENT_SHADER));gl.linkProgram(pr);
 if(!gl.getProgramParameter(pr,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(pr));gl.useProgram(pr);
 const l={};for(const k of ['cam','cs','model','yaw','rotation','mode','pass','time','kind','wind'])l[k]=gl.getUniformLocation(pr,k);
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
 function shadowMap(){
 const depth=gl.createTexture();bind(4);gl.bindTexture(gl.TEXTURE_2D,depth);
 gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT24,SZ,SZ);
 for(const [key,v]of [[gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE],[gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL],[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,key,v);
 return depth;
 }
 const depth=shadowMap();
 gl.uniform1i(gl.getUniformLocation(pr,'shadows'),4);
 const frame=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,frame);
 gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,depth,0);
 gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
 if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Shadow target unavailable');
 gl.bindFramebuffer(gl.FRAMEBUFFER,null);
 function mesh(data,indices){
 const vao=gl.createVertexArray();gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
 gl.bufferData(gl.ARRAY_BUFFER,data instanceof Float32Array?data:new Float32Array(data),gl.STATIC_DRAW);
 for(let a=0;a<3;a++){gl.vertexAttribPointer(a,3,gl.FLOAT,false,36,a*12);gl.enableVertexAttribArray(a)}
 if(indices){gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices instanceof Uint32Array?indices:new Uint32Array(indices),gl.STATIC_DRAW)}
 return {vao,count:indices?indices.length:data.length/9,index:!!indices};
 }
 function height(x,y){return relief(x,y)*(1-ramp(0,140,masks.lookup(x,y)))}
 function landscape(step=8,alt=height){
 const w=DX/step,h=DY/step,idx=new Uint32Array(w*h*6),v=new Float32Array((w+1)*(h+1)*9),z=[];let q=0;
 for(let j=0;j<=h;j++)for(let i=0;i<=w;i++)z.push(alt(X0+i*step,Y0+j*step));
 for(let j=0;j<=h;j++)for(let i=0;i<=w;i++){
 const k=j*(w+1)+i,b=k+w+1;
 v.set([X0+i*step,Y0+j*step,z[k],((z[k-1]||0)-(z[k+1]||0))/(step*2),((z[k-w-1]||0)-(z[b]||0))*pitch/(step*2),1,1,1,1],k*9);
 if(i<w&&j<h){idx.set([k,k+1,b,b,k+1,b+1],q);q+=6}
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
 const height3=(x,y)=>ridge(x,y)*(1-ramp(0,140,masks.lookup(x,y)));
 const upland=landscape(4,height3);
 const start=footprints.length;
 const plots=[];
 let hutsSeed;
 const country=model(tri=>{
  wildwood(tri,height3,masks.lookup);
  hutsSeed=seed;
  buildHamlets(tri,height3,masks.lookup,(...args)=>plots.push(args));
  outcrops(tri,height3,masks.lookup);
  for(const [x,y] of plots)if(rnd()<.68){
   const a=x-7-rnd()*4,b=y+rnd()*6-3;
   if(!masks.lookup(a,b,0)&&!masks.lookup(a,b,1))canopy(tri,a,b,height3(a,b),1.8+rnd()*2.7)
  }
  riverLife(tri,height3,masks.lookup);
 });
 texture(7,'delta',valleyMap(start,plots));texture(8,'plots',paddies());
 texture(9,'foliage',woodlandAtlas());texture(10,'detail',null);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
 // E reuses D's settlement locations and field texture. Tree silhouettes and
 // the rock exposure follow the new slope, with an independent wind clock.
 const heightE=(x,y)=>escarpment(x,y)*(1-ramp(0,140,masks.lookup(x,y)));
 const ranges=landscape(4,heightE);
 const woodStart=footprints.length;
 const woods=model(tri=>woodlandE(tri,heightE,masks.lookup,footprints.slice(start,woodStart)));

 texture(12,'forestE',hanCanopy());
 seed=hutsSeed;
 const pads=[];
 const villages=model(tri=>buildHamlets(tri,heightE,masks.lookup,(...p)=>pads.push(p)));
 texture(11,'shadeE',valleyMap(woodStart,pads,true));
 const cliffs=model(tri=>buildScarps(tri,heightE,masks.lookup));
 const river=model(tri=>{outcrops(tri,heightE,masks.lookup,true);riverLife(tri,heightE,masks.lookup)});
 const wisps=model(tri=>{
  const spots=[[439,383,11],[520,397,11],[479,361,15]];
  for(const row of plots)if(rnd()<.13)spots.push([row[0],row[1],heightE(row[0],row[1])+5]);
  for(const [x,y,z]of spots){
   const size=18+rnd()*16;
   const p=(a,b)=>[x+size*(a-.18),y/pitch,z+b*size,a,b];
   const a=p(0,0),b=p(1,0),c=p(1,1),d=p(0,1);
   tri(a,b,c,'#ffffff');tri(c,d,a,'#ffffff')
  }
 });
 gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
 function draw(obj,kind,x=0,y=0,z=0,scale=1,angle=0){
 f('kind',kind);gl.uniform4f(l.model,x,y,z,scale);gl.uniform2f(l.rotation,Math.cos(angle),Math.sin(angle));gl.bindVertexArray(obj.vao);
 if(obj.index)gl.drawElements(gl.TRIANGLES,obj.count,gl.UNSIGNED_INT,0);else gl.drawArrays(gl.TRIANGLES,0,obj.count);
 }
 // A reflected silhouette atlas is valid across pans and zooms. Only angular
 // camera motion changes the projected geometry relative to the water.
 function reflectionTarget(){
  const w=2640,h=1880;
  const tex=gl.createTexture();bind(13);gl.bindTexture(gl.TEXTURE_2D,tex);
  gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,w,h);
  for(const t of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,t,gl.LINEAR);
  const fb=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
  const rb=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,rb);
  gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,w,h);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,rb);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Reflection target unavailable');
  gl.uniform1i(gl.getUniformLocation(pr,'mirrorMap'),13);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  let angle=-3,turn=0;
  return (el,az)=>{
   if(Math.abs(el-angle)+Math.abs(az-turn)<.012)return;
   angle=el;turn=az;
   gl.disable(gl.SCISSOR_TEST);gl.bindFramebuffer(gl.FRAMEBUFFER,fb);bind(13);gl.bindTexture(gl.TEXTURE_2D,null);
   gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   f('pass',2);draw(woods,1);draw(stone,1);draw(villages,1);draw(river,1);draw(fort,1,478,385,.35,8.38,-.075);
   gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.bindTexture(gl.TEXTURE_2D,tex)
  }
 }
 const reflect=reflectionTarget();
 const shadowCache=new Map([[1,depth]]);
 function depthFor(m){
  if(shadowCache.has(m))return shadowCache.get(m);
  const d=shadowMap();shadowCache.set(m,d);return d;
 }
 const lit=new Set();
 function scenery(m){
 draw(m===4?ranges:m===3?upland:land,0);
 if(m===0)return;
 draw(fort,1,478,385,.35,8.38,-.075);
 if(m===4){draw(cliffs,1.25);draw(woods,1);draw(villages,1);draw(river,1)}
 else draw(m===3?country:grove,1);
 draw(stone,1);
 if(m===2)draw(extra,1);
 }
 return function paint(v,m,clock,units,cut){
 const {cx,cy,w,h,zoom,el,az}=v;
 f('mode',m);f('time',m===4?v.breeze??clock:clock);f('wind',v.breeze??clock);
 gl.uniform4f(l.cam,cx,cy,zoom*2/w,zoom*2/h);gl.uniform2f(l.cs,Math.cos(el),Math.sin(el));gl.uniform2f(l.yaw,Math.cos(az),Math.sin(az));
 bind(4);const target=depthFor(m);
 if(!lit.has(m)){
 gl.disable(gl.SCISSOR_TEST);
 gl.bindFramebuffer(gl.FRAMEBUFFER,frame);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,target,0);gl.bindTexture(gl.TEXTURE_2D,null);
 gl.viewport(0,0,SZ,SZ);f('pass',1);
 gl.clear(gl.DEPTH_BUFFER_BIT);scenery(m);gl.bindFramebuffer(gl.FRAMEBUFFER,null);lit.add(m);
 }
 gl.bindTexture(gl.TEXTURE_2D,target);
 if(m===4)reflect(el,az);
 f('pass',0);gl.viewport(0,0,canvas.width,canvas.height);
 if(cut){gl.enable(gl.SCISSOR_TEST);gl.scissor(0,0,Math.round(canvas.width*cut),canvas.height)}else gl.disable(gl.SCISSOR_TEST);
 gl.clearColor(.35,.385,.31,1);gl.clear(gl.DEPTH_BUFFER_BIT|gl.COLOR_BUFFER_BIT);
 scenery(m);
 if(m>0)for(const [i,p]of units.entries()){
 const x=p.x,y=p.y,z=(m===4?heightE:m===3?height3:height)(x,y)*(m===1?.57:1)+.75;
 const obj=tracks[i].g[(Math.floor(clock*4)+i)%2];
 draw(obj,3,x,y,z,11.5,p.angle);draw(obj,2,x,y,z,11.5,p.angle)
 }
 if(m===4){
  gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
  draw(wisps,4);gl.depthMask(true);gl.disable(gl.BLEND)
 }
 gl.disable(gl.SCISSOR_TEST);
 }
}