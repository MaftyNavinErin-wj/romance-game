// Rebuild from the approved P file only. All extra terrain stays isolated from LM and battle state.
const fs=require('fs'),assert=require('node:assert/strict');
process.chdir(__dirname);
const read=f=>fs.readFileSync(f,'utf8').replace(/^\uFEFF/,'');
const root='../map-playtest-build/',src=read(root+'tianxia-p.html');
assert.equal(require('crypto').createHash('sha256').update(src).digest('hex'),'3e75af6c126fac55d65427aca1707844e542c0a819d04ebafc53fb0107665b4d');
let [head,body]=src.split('<script>'),[js,end]=body.split('</script>');
js=js.replaceAll("\\r\\n","\\n"); const L=js.split(/\r?\n/),part=(i,j)=>L.slice(i,j+1).join('\n');
const atlas=require('./atlas-data.json'),terrain=require('./map.json').terrain;
const cfg=require('./q-basins.cjs'),ids=new Set();
for(const r of cfg){
 const x=r.x,y=r.y;
 r.grid=[];
 for(let i=x-13;i<=x+13;i++)for(let j=Math.floor(y)-12;j<=Math.ceil(y)+13;j++){
 const t=terrain[[i,j]];assert(t);r.grid.push({q:i,r:j,t})
 }
 for(const id of Object.keys(r.towns)){
 const t=atlas.cities.find(c=>c.id===id);assert(t);assert(!ids.has(id));ids.add(id);
 assert(Math.abs(t.col-x)<=8&&Math.abs(t.row-y)<=8.5,id)
 }
 r.roads=atlas.roads.map(a=>a.points.filter(p=>Math.abs(p.col-x)<=13&&Math.abs(p.row-y)<=12).map(p=>[p.col,p.row])).filter(s=>s.length>1);
 for(let a of r.gates)assert(r.roads.some(l=>l.some(([q,j])=>q===a[0]&&j===a[1])));
}
// The fort keeps its exterior footprint. Change its civic buildings and pennant colors by city.
const fortSource=part(341,895).replace('buildFort(tri)','regionalFort(tri,town)').replace('let seed = 0x5849414e;', 'let seed = 0x5849414e + town.q*29 + town.r;')
 .replace("'#32506a'", "P.ink[town.fac]").replace("'#28445b'", "P.ink[town.fac]")
 .replace('  // Small blue', `
  const imperial=town.id==='changan'||town.id==='luoyang', capital=town.capital;
  if(imperial||capital){
   const tiles=imperial?'#3e5059':'#395446';
   hall(0,-3.39,1.76,3.68,1.28,.93,{ornate:true,tiles,color:'#986047'});
   for(const s of [-1,1]){
    box(2.12*s-.3,2.12*s+.3,.96,1.6,.04,1.52,'#886f57',cap);
    hall(s*2.12,1.26,1.45,.94,.72,.53,{tower:true,tiles,color:'#99563b'});
    if(town.id==='luoyang')hall(s*2.12,1.26,2.1,.73,.61,.44,{tower:true,tiles,color:'#855339'});
   }
  }
  if(town.id==='shouchun'||town.id==='yizhou_n'){
   for(const s of [-1,1])hall(s*6.95,-5.12,2.27,1.98,1.17,1.06,{tower:true,ornate:true,color:'#80553a'})
  }
  // Small blue`);
const model=[
'async function terrainQ(cfg,canvas){',
part(175,176).replace('7889','cfg.x*1247'),
'const footprints=[];let waterMask,heightLive;',
read('q-land.js'),
fortSource,part(327,340),part(1293,1751).replace('townPad(x,y)>.4','townPad(x,y)>.015').replace('placed.push([x,y,s]);','if(townPad(x,y)>.15)placed.push([x,y,s]);').replace('const town = x > 393 && x < 563 && y > 337 && y < 430;', 'const town = false;').replace('||Math.abs(x-549)<19&&Math.abs(y-521)<34||Math.abs(x-369)<20&&Math.abs(y-418)<8',''),
part(1752,2397).replaceAll('211.,1264.', '313.,1535.').replaceAll('433.,1541.', '535.,1670.').replace('antialias:true','antialias:true').replaceAll('vec2(478.,385.)','vec2(9999.)').replace('const SZ=2048','const SZ=2048'),
part(2416,2478).replace('const fort=model(buildFort),ship=model(ferry);','const forts=new Map(towns.map(t=>[t,model(tri=>regionalFort(tri,t))]));').replace('draw(fort,','draw(forts.get(t),').replace('landscape(4,heightE)','landscape(5,heightE)').replace('draw(fort,1.11,t.u,t.v,.33,t.size,t.angle)','draw(fort,1.11,t.u,t.v,.33,t.size,t.angle)').replace('model(tri=>crossings(tri,heightE))','model(tri=>crossings(tri,heightE,masks.lookup))').replace('texture(11,\'shadeE\',details);','bind(11);gl.bindTexture(gl.TEXTURE_2D,detailQ);gl.uniform1i(gl.getUniformLocation(pr,\'shadeE\'),11);').replace("texture(7,'delta',details)","const detailQ=texture(7,'delta',details)"),
'function scenery(){draw(ranges,0);structures()}',
part(2481,2501),part(2518,2520),
'const paint=await renderer(canvas,surface(2,2));if(!paint)throw Error("WebGL 2");return {paint,towns,point,origin,canvas,heightE:heightLive,bridges,gates:cfg.gates}}'
].join('\n').replace('function renderer(canvas,photo)','async function renderer(canvas,photo)').replace(/^(const (?:masks|forts|ranges|woods|villages|details|stone)=)/gm,'await breatheQ();$1');
function patch(old,value){assert(js.includes(old),old);js=js.replace(old,()=>value)}
head=head.replace('<div id="worldP">',()=>'<div id="worldP">'+read('q-hud.html'));
patch('function frameP(){','function frameP(){if(Q.zone)return frameQ();');
patch('function actionP(id){','function actionP(id){if(actionQ(id))return true;');
patch('function visitP(id){','function visitP(id){const region=regionQ(id);if(region)return openQ(region,id);');
patch("townP(t.id)?'可进入沙盘':'城池'","townP(t.id)?'可进入沙盘':regionQ(t.id)?'查看山川':'城池'");
patch("t.name,townP(t.id)?'here':''","t.name,townP(t.id)||regionQ(t.id)?'here':''");
patch("function hoverP(x,y){","function hoverP(x,y){if(Q.zone){ink.style.cursor=pickQ(x,y)?'pointer':'grab';return}");
patch("function tapP(x,y,b){","function tapP(x,y,b){if(Q.busy)return;if(Q.zone)return tapQ(x,y,b);");
patch("function backP(){","function backP(){if(Q.busy)return;if(Q.zone)return exitQ();");
patch("function wheelP(f,x,y){","function wheelP(f,x,y){if(Q.busy)return true;if(Q.zone){zoomQ(f,x,y);return true}if(P.wide&&f>1&&!anim){const t=hitP(x,y);if(t&&regionQ(t.id)) {visitP(t.id);return true}}");
patch("if(!N.active&&P.wide){if(drag.b===0)","if(Q.zone){if(drag.b===2){az+=u*.005;el=clamp(el+v*.003,.52,1.09)}else move(-u,-v);Q.fit=false;limitQ()}else if(!N.active&&P.wide){if(drag.b===0)");
patch("clearHover();resize();if(P.wide&&P.fit)","clearHover();resize();if(Q.busy)return;if(Q.zone){resizeQ();return}if(P.wide&&P.fit)");
patch("if(!P.wide)return;\n const cp=","if(!P.wide||Q.zone)return;\n const cp=");
patch('if(!e.isPrimary||drag||','if(Q.busy||Q.leaving||(Q.zone&&anim?.duration>900)||!e.isPrimary||drag||');
patch('function startP(){','function startP(){menuQ();');
patch('try{document.fonts.load','const basinsQ='+JSON.stringify(cfg)+';\n'+model+'\n'+read('q-view.js')+'\ntry{document.fonts.load');
new Function(js);fs.writeFileSync(root+'tianxia-q.html',head+'<script>'+js+'</script>'+end);console.log('Q',ids.size,js.length)

