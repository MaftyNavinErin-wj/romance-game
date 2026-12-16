'use strict';
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r139-intel',async page=>{
  await page.evaluate(()=>{
    const eq=(a,b,label)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(label+' '+JSON.stringify(a));};
    const id='chengdu',def=CITY_MAP[id],key=hkey(def.q,def.r);
    eq(fuzzyGenDisplay({squads:[]},100),'不明将领','unidentified army');
    const zero=fogBFS(def.q,def.r,0);zero.push('foreign');
    eq(fogBFS(def.q,def.r,0),[key],'cache isolation');
    const fog=G.fog.wei={};
    G.fogControlKnown.wei={};
    markCityAreaExplored('wei',fog,'absent',G.turn,0);
    eq(Object.keys(fog),[],'absent city');
    markCityAreaExplored('wei',fog,id,G.turn,0,{grantControl:false});
    eq(Object.keys(fog),[key],'zero radius');
    eq(!!G.fogControlKnown.wei[id],false,'scouting does not grant control');
    delete G.fog.wu;
    delete G.fogSnap.wei;
    const previous={fac:'wei',turn:G.turn-1};
    G.fogSnap.shu[id]={...previous};
    G.fog.shu[key]=FOG_EXPLORED;
    fog[key]=FOG_VISIBLE;
    updateFogCitySnapshot(id,'shu');
    eq(G.fogSnap.wei[id],{fac:'shu',turn:G.turn},'visible transfer');
    eq(G.fogSnap.shu[id],previous,'preserve stale intel');
    delete G.initialCityFac;
    ensureInitialCityFacs();
    eq(G.initialCityFac[id],CITIES_DEF.find(c=>c.id===id).fac,'restore original ownership');
    // Reduced scenario: duplicate and orphaned road must not affect the adjacency graph.
    const [a,b]=ROADS[0],count=ROADS.length;
    try{
      ROADS.push([b,a],[a,'absent']);
      G._cityNeighbors=null;ensureCityNeighbors();
      eq([G._cityNeighbors[a].filter(v=>v===b).length,G._cityNeighbors[b].filter(v=>v===a).length,
        G._cityNeighbors[a].includes('absent')],[1,1,false],'unique reciprocal links');
    }finally{ROADS.length=count;}
    // SVG river sampling, including consecutive cubic segments and an incomplete final segment.
    const line=sampleSvgPathPoints('M0 0 C 0 10 10 10 10 0 10 -10 20 -10 20 0 1 2',1);
    eq([line[0],line.at(-1),line.filter(p=>p.x===10&&p.y===0).length],
      [{x:0,y:0},{x:20,y:0},1],'cubic junction');
    if(!line.some(p=>p.y>7)||!line.some(p=>p.y< -7))throw Error('river curve flattened');
    eq(sampleSvgPathPoints('C1 1 2 2 3 3'),[],'orphan segment');
  });
});
module.exports={run};
