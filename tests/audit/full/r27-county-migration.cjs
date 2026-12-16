'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r27-county-migration');
  try {
    await start214ShuDirect(page);
    const result=await page.evaluate(()=>{
      const data=JSON.parse(_serializeG());
      for(const c of Object.values(data.cities)) delete c.counties;
      _deserializeG(JSON.stringify(data));
      const old=JSON.parse(_serializeG());
      const c=old.cities.chengdu;
      const count=c.counties.length;
      c.counties[0].loyalty=41;
      c.counties[0]._initPop=7000;
      c.gentry=60;
      const removed=c.counties.pop().name;
      const first=c.counties[0].name;
      const template=COUNTY_DATA.chengdu;
      for(const t of template) t.popShare*=2;
      try{
        _deserializeG(JSON.stringify(old));
        const restored=G.cities.chengdu.counties;
        return [count,restored.length,restored.find(x=>x.name===removed).loyalty,
          restored.find(x=>x.name===first).loyalty,restored.find(x=>x.name===first)._initPop,
          restored.reduce((s,c)=>s+c.popShare,0),G.cities.chengdu.gentry===_aggregateGentry(G.cities.chengdu)];
      } finally {for(const t of template)t.popShare/=2;}
    });
    assert.ok(result[0]>1);
    assert.deepEqual(result.slice(1,5),[result[0],60,41,7000]);
    assert.ok(Math.abs(result[5]-1)<1e-8&&result[6]);
    console.log('PASS r27-county-migration');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
