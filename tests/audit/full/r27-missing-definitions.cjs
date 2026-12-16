'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r27-missing-definitions');
  try {
    await start214ShuDirect(page);
    const result=await page.evaluate(()=>{
      const s=SCENARIOS['214'];
      const samples=[];
      function reject(key,obj,entry){
        if(obj)obj[key]=entry;
        try {materializeScenario(obj?'214':key);samples.push('accepted');}
        catch(e){samples.push(e.message);}
        finally {if(obj)delete obj[key];}
      }
      const before=[G.turn,G.playerFac,G.cities.chengdu.pop,G.generals.shu.length];
      reject('notRegistered');
      reject('missingFac',s.factions,{});
      reject('missingCity',s.cities,{});
      reject('missingGen',s.generals,{status:'active',fac:'shu'});
      reject('missingWild',s.generals,{status:'wild'});
      const city=getCityStats(['产马','产铁','未设置']);
      return [samples,before,[G.turn,G.playerFac,G.cities.chengdu.pop,G.generals.shu.length],city.horseM,city.ironM];
    });
    for(const [i,phrase] of ['unknown scenarioId','FACTION_BASE missing','CITY_BASE missing','missing active general','missing wild/pending general'].entries())assert.ok(result[0][i].includes(phrase),result[0][i]);
    assert.deepEqual(result[1],result[2]);
    assert.deepEqual(result.slice(3),[3,2]);
    console.log('PASS r27-missing-definitions');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
