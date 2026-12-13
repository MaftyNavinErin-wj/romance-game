'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r29-betray-retreat');
  try {
    await start214ShuDirect(page);
    const state=await page.evaluate(()=>{
      const city=G.cities.hanzhong;
      const old=city.fac;
      const create=(fac,troops)=>createUnit({fac,spawnCityId:city.id,
        squads:[{genName:null,troops,maxTroops:troops,morale:75,type:'heavy'}]});
      const weak=create(old,199),survivor=create(old,200),enemy=create('wei',1500);
      Object.assign(enemy,{status:'siege',siegeTarget:city.id});
      G.units=[weak,survivor,enemy];
      _triggerGentryBetray(city.id,'wei');
      return [city.fac,getUnitTroops(weak),getUnitTroops(survivor),survivor.squads[0].morale,
        enemy.status,enemy.siegeTarget??null,city.occupied];
    });
    console.log(state);
    assert.deepEqual(state,['wei',0,140,20,'garrison',null,12]);
    console.log('PASS r29-betray-retreat');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
