'use strict';
const assert=require('node:assert/strict');
const {battleCase}=require('../r20-battle-fixture.cjs');
// Boundary checks. A forced function input is not evidence that the UI allows that order.
const run=battleCase('r110-endpoints',async page=>{
  const result=await page.evaluate(()=>{
    const {army,stage,field,at,roll}=battleFixture;
    const init=()=>{
      G.selFac=G.playerFac='wu';
      initGame('214');
      roll(.99);
      G.diplo['wei-shu'].status=G.diplo['shu-wei'].status='enemy';
    };
    init();
    const home=CITY_MAP.xuchang;
    const pos={col:home.q,row:home.r};
    const near=hexNeighbors(...at(pos)).find(p=>!HEX_CITY[hkey(...at(p))]&&!isWaterHex(...at(p))&&getHexMoveCost(...at(p),'heavy')<999);
    const defending=army('wei','张辽',9000,{pos,status:'halt',movePath:['luoyang']});
    const raider=army('shu','马谡',500,{pos:near});
    stage(defending,raider);
    const camped=_execSetCamp('wei',{leader:'张辽'});
    const campReport=resolveCampBattle([raider],[defending],'assault','许昌',false);
    const camp=[camped,campReport.atkWins,defending.status,getUnitNodeId(defending),defending.movePath];
    const relations=[];
    for(const status of ['enemy','vassal']){
      init();
      for(const key of ['wei-shu','shu-wei'])Object.assign(G.diplo[key],{status,rel:10,suzerain:status==='vassal'?'wei':null});
      const a=army('wei','张辽',3000);
      const b=army('shu','马谡',3000,{pos:hexNeighbors(...at(field))[0]});
      stage(a,b);
      const selectable=!!collectBattleSides(a,b);
      _resolveBattleEngagement([a],[b],'对照',null);
      relations.push([selectable,G.diplo['wei-shu'].rel,G.diplo['shu-wei'].rel]);
    }
    init();
    const u=army('wu','甘宁',3000,{_apRemaining:5});
    stage(u);
    const wall=Object.keys(HEX_TERRAIN).map(hparse).find(p=>!HEX_CITY[hkey(...at(p))]&&getHexMoveCost(...at(p),'heavy')>=999);
    const normal=issueUnitMove(u,...at(wall),null,false);
    const astar=hexAstar;
    // Force an invalid path that normal A* excludes. The unit must not enter the tile.
    hexAstar=()=>({path:[field,wall],cost:999});
    try{issueUnitMove(u,...at(wall),null,false);}finally{hexAstar=astar;}
    processUnitMovement();
    const blocked=[normal,u.hq===field.col&&u.hr===field.row,getUnitTroops(u),u._apRemaining];
    init();
    const guard=army('wei','张辽',5000,{pos,status:'garrison'});
    const enemy=army('shu','马谡',3200,{pos:near,status:'siege',siegeTarget:'xuchang'});
    stage(guard,enemy);
    G.fog.wu[hkey(...at(pos))]=FOG_VISIBLE;
    selCity('xuchang');
    const visible=!!document.querySelector('button[onclick^="sortieFromCity"]');
    sortieFromCity('xuchang');
    const direct=[visible,_battleReports.length,!!_currentBattleConfirm,!!enemy.squads[0]._siegeDebuff];
    return {camp,relations,blocked,direct};
  });
  console.log(JSON.stringify(result));
  assert.deepEqual(result.camp,[true,false,'camp','xuchang',['xuchang']]);
  assert.deepEqual(result.relations,[[true,8,8],[false,10,10]]);
  assert.deepEqual(result.blocked,[false,true,3000,5]);
  assert.deepEqual(result.direct,[false,1,false,false]);
});
module.exports={run};
