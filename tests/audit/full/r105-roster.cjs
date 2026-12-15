'use strict';
const assert = require('node:assert/strict');
const {battleCase} = require('../r20-battle-fixture.cjs');
const run = battleCase('r105-roster', async page => {
  for(const mode of ['fatal','captured','empty','skills']){
    const out = await page.evaluate(async mode=>{
      G.playerFac=G.selFac='wei';
      initGame('214');
      const {stage,army,at,roll}=battleFixture;
      const c=Object.assign(G.cities.shangyong,{fac:'shu',garrison:50,siegeDecay:1,morale:10});
      const {q,r}=CITY_MAP[c.id];
      const name=mode==='skills'?'郝昭':'马谡';
      if(!hasFacGen('shu',name)) surrenderGen(name,'shu');
      if(!hasFacGen('shu',name))throw Error('guard missing from defending roster');
      const pos=hexNeighbors(q,r).find(p=>!HEX_CITY[hkey(...at(p))]&&!isWaterHex(...at(p))&&getHexMoveCost(...at(p),'heavy')<999);
      const a=army('wei',mode==='skills'?'乐进':'张辽',14000,{pos,status:'siege',type:'siege',siegeTarget:c.id});
      const d=army('shu',name,50,{pos:{col:q,row:r},status:'garrison'});
      stage(a,d);
      G.selUnitId=d.id;
      if(mode==='fatal') checkWounded(name);
      // Hold the breakout roll separate from the preceding battle's wound/capture roll.
      const battle=resolveBattle;
      resolveBattle=(...args)=>{
        const report=battle(...args);
        roll(mode==='empty' ? .01 : .99);
        return report;
      };
      roll(mode==='empty'||mode==='skills' ? .99 : .01);
      let report;
      try{report=resolveSiegeBattle([a],[d],c,c.name);}finally{resolveBattle=battle;}
      const read=()=>[!!G.deadGenerals?.has(name),hasFacGen('shu',name),
        (G._pendingPrisoners||[]).filter(p=>p.name===name).length,
        G.units.some(u=>u.id===d.id),G.selUnitId===d.id];
      const first=read();
      if(!await saveToSlot(1)||!await loadFromSlot(1))throw Error('save/load');
      return {first,reloaded:read(),name,dead:report.deathReports||[],captured:report.siegeCaptureReports.map(p=>p.name),
        lost:[report.defLost,report.defTroops],skills:report.skillLogs?.map(s=>s.gen),breakout:report.breakoutReports};
    },mode);
    console.log(mode,JSON.stringify(out));
    assert.deepEqual(out.lost,[100,100]);
    assert.deepEqual(out.first,out.reloaded);
    assert.deepEqual(out.dead,mode==='fatal'?[out.name]:[]);
    assert.deepEqual(out.captured,mode==='captured'?[out.name]:[]);
    assert.deepEqual(out.first,[mode==='fatal',mode!=='fatal',Number(mode==='captured'),false,false]);
    if(mode==='skills')assert.deepEqual(out.skills.slice(0,2),['郝昭','乐进']);
  }
});
module.exports={run};
