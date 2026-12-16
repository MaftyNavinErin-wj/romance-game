'use strict';
const assert=require('node:assert/strict');
const {battleCase}=require('../r20-battle-fixture.cjs');
const run=battleCase('r114-unit-sequence',async page=>{
  for(const year of ['190','214']){
    const out=await page.evaluate(async year=>{
      G.playerFac=G.selFac=year==='190'?'caocao':'wei';
      initGame(year);
      const {roll}=battleFixture;
      roll(0);
      G.turn=153;
      const city=Object.values(G.cities).find(c=>c.fac===G.playerFac&&c.pop>50000);
      _triggerMinorRebellion(city);
      const rebel=G.units.find(u=>u.rebelOrigin===city.id);
      if(!rebel||rebel.id!=='rebel_'+city.id+'_153')throw Error('missing rebellion');
      if(!await saveToSlot(1))throw Error('save');
      const next=newUnitId();
      if(!await loadFromSlot(1))throw Error('restore');
      const actual=newUnitId();
      const restored=G.units.some(u=>u.id===rebel.id);
      const legacy=[];
      for(const id of [700,'u700','700']){
        const snap=JSON.parse(_serializeG());
        snap.units[0].id=id;
        snap.__meta._unitIdCounter=1;
        _deserializeG(JSON.stringify(snap));
        legacy.push(newUnitId());
      }
      return {next,actual,restored,legacy};
    },year);
    console.log(year,JSON.stringify(out));
    assert.equal(out.actual,out.next);
    assert.ok(out.restored);
    assert.deepEqual(out.legacy,['u701','u701','u701']);
  }
});
module.exports={run};
