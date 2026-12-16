'use strict';
const assert=require('node:assert/strict');
const {battleCase}=require('../r20-battle-fixture.cjs');
const run=battleCase('r108-priority',async page=>{
  const results=await page.evaluate(async()=>{
    const {army,stage,roll}=battleFixture;
    G.playerFac=G.selFac='wei';
    initGame('214');
    roll(0);
    const pos={col:CITY_MAP.chengdu.q,row:CITY_MAP.chengdu.r};
    const adjacent=hexNeighbors(pos.col,pos.row).filter(p=>!isWaterHex(p.col,p.row)&&getHexMoveCost(p.col,p.row,'heavy')<999);
    const a=army('wei','张辽',2000,{pos:adjacent[0]});
    const b=army('wu','甘宁',2000,{pos:adjacent[1],_noSupplyTurns:2});
    const c=army('shu','马谡',2000,{pos,_noSupplyTurns:2});
    stage(a,b,c);
    G.diplo['wei-shu'].status=G.diplo['shu-wei'].status='enemy';
    G.diplo['wei-wu'].status=G.diplo['wu-wei'].status='neutral';
    for(const u of [b,c])G.fog.wei[hkey(u.hq,u.hr)]=FOG_VISIBLE;
    const contact=EVENT_DEFS.find(e=>e.id==='enemy_starving').condition('wei').enemyGen;
    G.playerFac=G.selFac='wu';
    initGame('214');
    ensureCityNeighbors();
    const matrix=_aiGetThreatMatrix;
    const choices=[];
    try{
      const fac=G.factions.wei;
      G.diplo['wei-shu'].status=G.diplo['shu-wei'].status='enemy';
      for(const city of Object.values(G.cities)){
        city.fac='shu'; city.recruitedThisTurn=true; city.billetPool=[];
      }
      const pair=[G.cities.luoyang,G.cities.xuchang];
      for(const city of pair)city.fac='wei';
      G.generals.wei=[G.generals.wei.find(g=>g.name==='张辽')];
      _aiGetThreatMatrix=()=>({highestThreat:2,threats:{shu:2}});
      for(const large of pair){
        stage();
        for(const city of pair){
          city.recruitedThisTurn=false;
          city.pop=city===large?500000:200000;
          if(!ROAD_ADJ[city.id].some(id=>G.cities[id]?.fac==='shu'))throw Error('not a front');
        }
        fac._aiPlan=null;
        fac._aiBudget={military:10000000};
        for(const id of Object.keys(fac.res))fac.res[id]=10000000;
        aiDoRecruit('wei');
        choices.push([G.units.length,getUnitNodeId(G.units[0])]);
      }
    }finally{_aiGetThreatMatrix=matrix;}
    const queue=[];
    for(const valid of [false,true]){
      G.playerFac=G.selFac='wei';
      initGame('214');
      G.turn=22;
      stage();
      roll(.99);
      const ai=runAI,events=rollEventsV2;
      let applications=0;
      const id='audit_once';
      // Deliberately inject a pending record after rolling to exercise the last fast-forward guard.
      try{
        _fastForward=true;
        rollEventsV2=()=>{};
        runAI=async()=>{G._pendingEvent={fid:'wei',ctx:{fid:'wei',city:valid?G.cities.xuchang:G.cities.chengdu},
          def:{id,category:'intel',name:id,icon:'',cooldown:8,oneTime:true,
            choices:()=>[{disabled:true,effect(){throw Error('disabled');}},{effect(){applications++;}}]}};};
        await nextTurn();
        queue.push([G.turn,applications,G._eventFired?.[id]??null,G._eventCooldown?.[id]??null,!!G._pendingEvent]);
      }finally{_fastForward=false;runAI=ai;rollEventsV2=events;}
    }
    return {contact,choices,queue};
  });
  console.log(JSON.stringify(results));
  assert.equal(results.contact,'马谡');
  assert.deepEqual(results.choices,[[1,'luoyang'],[1,'xuchang']]);
  assert.deepEqual(results.queue,[[23,0,null,null,false],[23,1,23,8,false]]);
});
module.exports={run};
