'use strict';
const assert=require('node:assert/strict');
const {battleCase}=require('../r20-battle-fixture.cjs');
const run=battleCase('r107-blocked',async page=>{
  const out=await page.evaluate(async ()=>{
    G.playerFac=G.selFac='wei';
    initGame('214');
    const {army,stage,roll}=battleFixture;
    const city=G.cities.chengdu;
    const home=CITY_MAP.chengdu;
    const r=army('rebel','叛军',500,{pos:{col:home.q,row:home.r},rebelOrigin:city.id,hexPath:[]});
    stage(r);
    runRebelAI();
    const arrived=[r.status,r.hexPath.length];
    city.fac='rebel';
    const moves=getHexMoveCost;
    getHexMoveCost=()=>999;
    try{runRebelAI();}finally{getHexMoveCost=moves;}
    const blocked=[r.status,r.hexPath.length];
    city.fac='shu';
    const passing=army('shu','马谡',2000,{pos:{col:home.q,row:home.r},status:'march'});
    stage(passing);
    const route=hexAstar;
    hexAstar=()=>null;
    try{_triggerMajorRebellion(city);}finally{hexAstar=route;}
    const evacuation=[passing.status,getUnitTroops(passing),city.fac];
    initGame('214');
    G.turn=22;
    const field=army('rebel','叛军',500,{rebelOrigin:'chengdu',hexPath:[]});
    const guard=army('wei','张辽',8000,{pos:{col:home.q,row:home.r}});
    stage(field,guard);
    roll(.99);
    const ai=runAI,events=rollEventsV2,path=hexAstar;
    let battles=0;
    const fight=aiInitiateBattle;
    try{
      runAI=async()=>{};
      rollEventsV2=()=>{};
      hexAstar=(q,r,...rest)=>q===field.hq&&r===field.hr?null:path(q,r,...rest);
      aiInitiateBattle=(u,...rest)=>{if(u===field)battles++;return fight(u,...rest);};
      await nextTurn();
      const idle=[G.turn,battles,field.status,guard.status,_battleReports.length];
      _fastForward=true;
      _battleReports.push({playerWasAttacker:true});
      G._pendingSiegeAftermath=['xuchang'];
      await nextTurn();
      const deferred=[G.turn,G._pendingSiegeAftermath[0],_battleReports.length];
      _battleReports.length=0;
      G._pendingSiegeAftermath=null;
      return {arrived,blocked,evacuation,idle,deferred};
    }finally{
      runAI=ai;rollEventsV2=events;hexAstar=path;aiInitiateBattle=fight;_fastForward=false;
    }
  });
  console.log(JSON.stringify(out));
  assert.deepEqual(out.arrived,['halt',0]);
  assert.deepEqual(out.blocked,['halt',0]);
  assert.deepEqual(out.evacuation,['march',2000,'rebel']);
  assert.deepEqual(out.idle,[23,0,'halt','halt',0]);
  assert.deepEqual(out.deferred,[23,'xuchang',1]);
});
module.exports={run};
