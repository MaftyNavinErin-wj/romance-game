// node city-build.cjs <game checkout> <city-review.html> [other checkouts to compare]
const {chromium}=require('playwright-core'),fs=require('fs'),path=require('path'),{pathToFileURL}=require('url'),assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
 const variants={
   Hshort:{hefei:[65,30]},Hplain:{hefei:[65,31]},H3:{hefei:[64,31]},
   NX:{nanyang:[44,28],xinye:[44,31]},Lnear:{luocheng:[21,37]},
   C:{chaigang:[59,43]},Y:{yongan:[32,39]}
 };
 variants.joint={...variants.Hshort,...variants.NX};
 const out={};
 const p=await b.newPage();p.on('pageerror',e=>console.log('err',e.message));
for(const [dir,versions] of [[process.argv[2],true],...process.argv.slice(4).map(f=>[f,false])]){
 for(const year of ['190','214']){
 await p.goto(pathToFileURL(path.resolve(dir,'project_romance_v181.html')).href);
 const data=await p.evaluate(({year,variants,versions})=>{
  startAs(year==='190'?'liubiao':'shu',year);closeTutorial();
  const cc=CITIES_DEF.map(({id,q,r,name,size})=>({id,q,r,name,size,owner:G.cities[id].fac})),roads=ROADS,all={};
  const sim=changes=>{
    if(changes){
     for(const {id,q,r} of cc){const [a,b]=changes[id]||[q,r];for(const c of [CITY_MAP[id],CITIES_DEF.find(c=>c.id===id)])Object.assign(c,{q:a,r:b});}
     delete _hexTerrainCacheByScenario[G.scenarioId];buildHexTerrain();
    }
    const locations=CITIES_DEF.map(({id,q,r})=>[id,q,r]);
    const check=locations.every(([id,q,r])=>HEX_CITY[hkey(q,r)]===id);
    const route=(a,b,f)=>{
     const c=CITY_MAP[a],d=CITY_MAP[b],cost=hexAstar(c.q,c.r,d.q,d.r,'infantry',f);
     return cost?{ap:cost.cost,n:cost.path.length-1,steps:cost.path.map(s=>[s.col,s.row])}:null;
    };
    const routes=roads.map(([a,b])=>{
      const c=CITY_MAP[a],d=CITY_MAP[b],steps=roadHexPath(a,b).map(s=>[s.col,s.row]),inner=steps.slice(1,-1).map(([q,r])=>HEX_CITY[hkey(q,r)]).filter(Boolean);
      const fw=route(a,b,G.cities[a].fac),bw=route(b,a,G.cities[b].fac);
      return {a,b,steps,inner,dist:hexDist(c.q,c.r,d.q,d.r),fw,bw}
    });
    const measure=[['shouchun','hefei'],['chengdu','luocheng'],['nanyang','xinye'],['xinye','xiangyang'],['nanyang','xiangyang'],['chenliu','guandu'],['guandu','xuchang'],['guangling','donghai'],['wuchang','chaigang'],['yongan','yiling']].map(([a,b])=>({a,b,fw:route(a,b,G.cities[a].fac),bw:route(b,a,G.cities[b].fac)}));
    return {locations,check,routes,measure,terrain:{...HEX_TERRAIN},rd:Object.keys(HEX_ROAD).sort()};
  };
  all.current=sim(null);
  if(versions)for(const [k,v] of Object.entries(variants))all[k]=sim(v);
  return {cc,all,roads,rivers:RIVERS};
 },{year,variants,versions});
 console.log(dir,year,data.cc.length,data.roads.length,data.all.current.check);
 if(versions)out[year]=data;
 else assert.deepEqual(data.all.current.locations,out[year].all.current.locations);
 await p.goto('about:blank');
 }}
for(const year of ['190','214']){
 for(const s of Object.values(out[year].all))assert(s.check);
}
const d=out,dir=path.join(__dirname,'..');
const v=d[190],base=v.all.current;
function slim(b){return b?{ap:b.ap,n:b.n,steps:b.steps}:null}
const effects={};
const ids=Object.fromEntries(v.cc.map(c=>[c.id,c.name]));
for(const k of ['current','Hshort','Hplain','joint','NX','Lnear','C','Y','H3']){
 const m=d,t=m[190].all[k];
 const changes=t.locations.filter(([id,x,y])=>{let c=v.cc.find(o=>o.id===id);return c.q!==x||c.r!==y});
 const terrain=Object.entries(t.terrain).filter(([h,l])=>l!==base.terrain[h]);
 const routes=t.routes.map(x=>[x.a,x.b,x.steps]);
 const roads=t.rd;
 const byYear={};
 for(let y of [190,214]){
  const o=m[y].all[k],a=m[y].all.current;
  assert.equal(o.routes.length,111);assert(o.routes.every(e=>e.fw&&e.bw));assert.equal(o.rd.join(),roads.join());
  const diff=o.routes.map((r,i)=>{let prev=a.routes[i];return [ids[r.a],ids[r.b],prev.fw.ap,r.fw.ap,prev.bw.ap,r.bw.ap]}).filter(([, ,x,y,a,b])=>x!==y||a!==b);
  byYear[y]={diff,paths:o.measure.map(r=>[r.a,r.b,slim(r.fw),slim(r.bw)])};
 }
 console.log(k,byYear[190].diff.length,byYear[214].diff.length);
 effects[k]={changes,terrain,routes,roads,byYear}
}
const payload={cc:v.cc,rivers:v.rivers,terrain:base.terrain,effects};
const tpl=fs.readFileSync(path.join(__dirname,'city-template.html'),'utf8');
fs.writeFileSync(process.argv[3],tpl.replace('@DATA',()=>JSON.stringify(payload)).replace('@MAP',()=>fs.readFileSync(path.join(dir,'atlas/terrain.webp'),'base64')));

}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});