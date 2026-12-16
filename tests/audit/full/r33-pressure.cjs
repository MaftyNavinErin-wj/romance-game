'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');
(async()=>{
  const {browser,page,consoleCollector}=await launchGame('r33-pressure',context=>
    context.route('https://fonts.googleapis.com/**',route=>route.fulfill({body:''})));
  try{
    await start214ShuDirect(page);
    const data=await page.evaluate(()=>{
      const fid='shu', advisor='李严', name='黄权';
      G.turn=45;
      G.factions.shu.res.gold=10000;
      // Place the delayed wild officer in the available pool, without simulating a year.
      if(!G.wildPool.includes(advisor))G.wildPool.push(advisor);
      const random=Math.random;
      try{Math.random=()=>0;recruitWild(advisor)}finally{Math.random=random}
      if(!hasFacGen(fid,advisor))throw Error('advisor must be recruited');
      const id=getFactionIdentity(fid);
      const g=G.generals.shu.find(g=>g.name===name);
      const f=getGenFaction(name,fid);
      const states=FACTION_DEFS.find(x=>x.id===f).gentryStates;
      for(const c of Object.values(G.cities))if(c.fac===fid)c.prefect=null;
      for(const gen of G.generals.shu){delete G.genPost[gen.name];setRetainers(gen.name,0)}
      const details={f,states,tags:getGenFactions(name,fid),id:structuredClone(id)};
      if(!states?.length)return details;
      id.stage='regional';
      const mult=anchor=>{id.anchorState=anchor;return Number((_genInfluence(g,fid)*100/g.pol).toFixed(4))};
      details.mult=[mult(states[0]),mult(null)];
      id.stage='regime';
      const other=G.generals.shu.find(k=>k.role!=='ruler' && k.name!==advisor &&
        !getGenFactions(k.name,fid).includes(f) && !['founding','royalty'].includes(getGenFaction(k.name,fid)));
      G.generals.shu=G.generals.shu.filter(k=>[advisor,name,other.name].includes(k.name)||k.role==='ruler');
      details.other=other.name;
      details.cases=[];
      for(const post of [false,true]){
        if(post)G.genPost[advisor]=ALL_POSTS.find(p=>p.tier===3).name;
        const checked=new Set();
        for(let pol=1;pol<=100;pol++){
          G.turn++;
          g.pol=pol;
          other.pol=99;
          const influence=calcFactionInfluence(fid);
          const ratio=influence.factions[f].influence/influence.total;
          const band=ratio<0.03?0:ratio<0.05?1:ratio<0.07?2:ratio<0.1?3:4;
          if(checked.has(band))continue;
          checked.add(band);
          G.genFactionMod[name]=0;
          const preview=getGenFactionModBreakdown(name,fid);
          const detailsDelta=preview.items.reduce((s,i)=>s+i.delta,0);
          const penalty=preview.items.find(i=>/孤立无援|势单力薄/.test(i.label))?.delta??0;
          processFactionLoyalty();
          details.cases.push({active:genHasOffice(advisor,fid),post,band,ratio,penalty,detailsDelta,actual:G.genFactionMod[name]});
        }
      }
      return details;
    });
    console.log(data);
    assert.deepEqual(data.mult,[1.5,0.8]);
    assert.equal(data.cases.length,10);
    for(const row of data.cases){
      assert.equal(row.active,row.post);
      assert.equal(row.penalty,(row.post?[-.25,-.15,-.15,0,0]:[-.25,-.25,-.15,-.15,0])[row.band]);
      assert.equal(row.detailsDelta,row.actual);
    }
    consoleCollector.assertClean();
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
