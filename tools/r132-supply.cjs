'use strict';
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const assert=require('node:assert/strict');
const run=battleCase('r132-supply',async page=>{
  const data=await page.evaluate(()=>{
    G.playerFac=G.selFac='wei';initGame('214');
    const {army,stage}=battleFixture;
    const [key,territory]=Object.entries(_buildTerritoryMap()).find(([k,t])=>t.fac==='wei'&&t.dist>1&&!isWaterHex(...battleFixture.at(hparse(k))));
    const pos=hparse(key);
    const u=army('wei','曹仁',1000,{pos});
    stage(u);
    const box=document.getElementById('bdTip');
    const explain=(kind,id=u.id)=>{
      showUnitBreakdown(new MouseEvent('click',{clientX:90,clientY:70}),kind,id);
      return box.textContent;
    };
    const fac=G.factions.wei;
    fac._tech.researched=['train8','train9'];
    _techEffectCacheTurn=-1;
    fac.res.gold=5000;fac._salaryDebt=0;fac._postBuffs={};
    const skill=explain('combat');
    const stale=explain('combat','missing-unit')===skill;
    const city=G.cities[territory.cityId];
    city.storage=999999;
    u.squads[0].maxTroops=4500;
    const preview=getReinforcementPreview(u);
    const text=explain('reinforce');
    const {recover,goldCost}=preview.squads[0];
    processReinforcement();
    // An anonymous leader has no named passive or temperament. A stale type must clear prior content.
    const anonymous=army('wei','无名',1000,{pos});
    stage(anonymous);
    const plain=explain('combat',anonymous.id);
    const unknown=explain('stale-type',anonymous.id);
    return {skill,stale,text,plain,unknown,recover,goldCost,actual:u.squads[0].troops-1000,paid:5000-fac.res.gold};
  });
  assert.match(data.skill,/士气上限110（\+10）/);
  assert.match(data.skill,/刚毅/);
  assert(data.stale);
  assert.match(data.text,/己方领土内/);
  assert.doesNotMatch(data.text,/城中休整|官职加成/);
  assert.match(data.plain,/主将·无名/);
  assert.doesNotMatch(data.plain,/🏷|性情/);
  assert.equal(data.unknown,'');
  assert(data.recover>0);
  assert.equal(data.actual,data.recover);
  assert(Math.abs(data.paid-data.goldCost)<1e-6);
});
module.exports={run};
