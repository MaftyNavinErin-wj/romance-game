// node march-build.cjs <game checkout> <march-review.html>
const {chromium}=require('playwright-core'),fs=require('fs'),path=require('path'),{pathToFileURL}=require('url'),assert=require('node:assert/strict');
const variants={
 base:{}, plan:{hefei:[65,30],nanyang:[45,28],xinye:[44,31],west:true,pass:true,chaigang:[56,42],gorge:true,bank:true}
};
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
 const all={};
 const p=await b.newPage();p.on('pageerror',e=>console.error('ERR',e.message));
 for(const year of ['190','214']){
 await p.goto(pathToFileURL(path.resolve(process.argv[2],'project_romance_v181.html')).href);
 all[year]=await p.evaluate(async({year,variants,types})=>{
 startAs(year==='190'?'liubiao':'shu',year);closeTutorial();
 const towns=CITIES_DEF.map(({id,q,r,name})=>({id,q,r,name,f:G.cities[id].fac})),rivers=RIVERS.slice();
 const out={};const way=JSON.parse(JSON.stringify(ROAD_WAYPOINTS));
 // Keep movement intact. Bypass UI redraw, fog updates and delays in the isolated page.
 for(const k of ['renderAll','renderMap','renderAllLight','renderUnitsOnly','updateFog','_animateFogReveal','showNotif','clearMovePreview','log','sleep']) window[k]=()=>{};
 const move=_execInstantMarch;let moving;
 _execInstantMarch=(...args)=>moving=move(...args);
 async function trip(a,b,type){
   const from=CITY_MAP[a],to=CITY_MAP[b],fac=G.cities[a].fac;
   G.playerFac=fac;G.units=[];
   const u=createUnit({fac,spawnCityId:a,squads:[{genName:'校核',type,troops:3000}]});
   G.units=[u];
   const r=hexAstar(u.hq,u.hr,to.q,to.r,type,fac);
   if(!r)throw Error(a+' '+b+' blocked');
   const snapshot=()=>[u.hq,u.hr,u._apRemaining,u.status];
   const frames=[];
   moving=null;
   if(!issueUnitMove(u,to.q,to.r,b,false))throw Error('move '+a+' '+b);
   await moving;frames.push(snapshot());
   for(let i=1;u.status==='march'&&u.hexPath.length&&i<30;i++){
    u._apSpentThisTurn=false;processUnitMovement();frames.push(snapshot());
    if(frames.at(-2)[0]===u.hq&&frames.at(-2)[1]===u.hr)break;
   }
   const end=u.hq===to.q&&u.hr===to.r?'city':u.status==='siege'?('siege/'+u.siegeTarget):u.status;
   return {n:frames.length,end,ap:r.cost,frames,path:r.path.map(p=>[p.col,p.row]),via:r.path.slice(1,-1).map(v=>HEX_CITY[hkey(v.col,v.row)]).filter(Boolean)};
 }
 for(const [id,v] of Object.entries(variants)){
   for(const {id,q,r} of towns){
    const [x,y]=v[id]||[q,r];for(const c of [CITY_MAP[id],G.cities[id]])Object.assign(c,{q:x,r:y},hexToPixel(x,y));
   }
   RIVERS.splice(0,RIVERS.length,...rivers);
   for(const k of Object.keys(ROAD_WAYPOINTS))delete ROAD_WAYPOINTS[k];
   Object.assign(ROAD_WAYPOINTS,JSON.parse(JSON.stringify(way)));


   if(v.gorge){
    const {x,y}=CITY_MAP.yongan;
    RIVERS[3]='M252,454 Q268,'+(y+11)+' '+x+','+(y+9)+' Q'+(x+10)+','+(y+6)+' 312,410 '+rivers[3].split(' ').slice(1).join(' ');
   }
   if(v.bank)RIVERS[3]=RIVERS[3].replace('Q395,415 443,422 Q476,428 497,432','Q395,415 426,433 Q446,438 497,432');
   if(v.pass)ROAD_WAYPOINTS['hefei-xiangyang']=[[58,29]];
   if(v.west)ROAD_WAYPOINTS['hanzhong-nanyang']=[[41,30]];


   delete _hexTerrainCacheByScenario[G.scenarioId];buildHexTerrain();
   if(towns.some(({id})=>{const c=CITY_MAP[id];return HEX_CITY[hkey(c.q,c.r)]!==id}))throw Error(id);
   let rows={};
   for(const [s,t] of ROADS)for(const [a,b] of [[s,t],[t,s]])for(const type of types){
    const key=[a,b,type].join(':');
    rows[key]=await trip(a,b,type);
   }
   out[id]={rows,terrain:{...HEX_TERRAIN},roads:ROADS.map(([a,b])=>[a,b,roadHexPath(a,b).map(v=>[v.col,v.row])]),rivers:[...RIVERS]};
 }
 return {towns,out};
 },{year,variants,types:['light','heavy','cavalry','siege']});
 console.log(year);await p.goto('about:blank');
 }
 for(const {out} of Object.values(all))for(const layer of Object.values(out)){
   assert.equal(Object.keys(layer.rows).length,888);
   assert(Object.values(layer.rows).every(t=>t.end!=='march'));
 }
 const template=fs.readFileSync(path.join(__dirname,'march-template.html'),'utf8');
 fs.writeFileSync(process.argv[3],template.replace('@DATA',()=>JSON.stringify({variants,all})).replace('@MAP',()=>fs.readFileSync(path.join(__dirname,'../atlas/terrain.webp'),'base64')));
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});