'use strict';
const assert=require('node:assert/strict');
const {battleCase}=require('../r20-battle-fixture.cjs');
const run=battleCase('r82-starvation-watch',async page=>{
  const rows=await page.evaluate(async()=>{
    const {army,stage,field,at,roll}=battleFixture;
    const cases=[];
    const original=addUnitExp,apply=_applyCourtDecisions;
    for(const exhausted of [true,false]){
      G.playerFac=G.selFac='wei';
      initGame('214');
      roll(.99);
      G.turn=36;
      const watcher=army('wei','张辽',3200);
      const target=army('shu','魏延',1000,{pos:hexNeighbors(...at(field))[0],_aiRole:'attack'});
      stage(watcher,target);
      target.squads[0].troops=33;
      watcher._starvWatch={targetId:target.id,expireTurn:40};
      G._threatBonus={shu:{wei:5}};
      runRebelAI=rollEventsV2=()=>{};
      runAI=async()=>{
        target._noSupplyTurns=exhausted?getUnitRationTurns(target):0;
        for(const c of Object.values(G.cities))if(c.fac==='shu')c.storage=0;
      };
      const awards=[],court=[];
      addUnitExp=(u,x,...args)=>{
        if(u===watcher)awards.push(x);
        return original(u,x,...args);
      };
      _applyCourtDecisions=(fid,...args)=>{
        if(fid==='wei') court.push(G.turn);
        return apply(fid,...args);
      };
      await fastForwardTurns(2);
      cases.push({exhausted,turn:G.turn,awards,court,troops:getUnitTroops(target),
        removed:!G.units.includes(target),watch:!!watcher._starvWatch});
    }
    return cases;
  });
  console.log(JSON.stringify(rows));
  for(const r of rows){
    assert.deepEqual([r.turn,r.removed,r.watch],[38,true,false]);
    assert.deepEqual(r.awards,r.exhausted?[200]:[]);
    assert.deepEqual(r.court,[37]);
    assert.equal(r.troops,r.exhausted?0:33);
  }
});
module.exports={run};
