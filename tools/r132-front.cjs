'use strict';
const assert=require('node:assert/strict');
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r132-front',async page=>{
  const data=await page.evaluate(()=>{
    const {army,stage,at,roll}=battleFixture;
    const city=G.cities.chengdu,{q,r}=CITY_MAP.chengdu;
    const inside={col:q,row:r};
    const neighbors=hexNeighbors(q,r).filter(p=>!HEX_CITY[hkey(...at(p))]&&!isWaterHex(...at(p))&&getHexMoveCost(...at(p),'heavy')<999);
    const [gate,flank]=neighbors;
    const dist=p=>hexDist(q,r,...at(p));
    const away=Object.keys(HEX_TERRAIN).map(hparse).find(p=>dist(p)===4&&!HEX_CITY[hkey(...at(p))]&&getTerrainAt(...at(p))==='plain');
    const def=army('shu','魏延',2400,{pos:inside,status:'garrison'});
    const a=army('wei','张辽',6000,{pos:gate});
    const shield=army('shu','马超',7000,{pos:flank});
    const ally=army('shu','赵云',1000,{pos:away,_aiRole:'attack',_aiTarget:'chengdu'});
    G.diplo['shu-wei'].status=G.diplo['wei-shu'].status='enemy';
    G.turn=12;roll(.5);
    const orig=[fuzzyEstimateWinRate,_aiEstimateSiegeWinRate,aiInitiateBattle];
    const threshold=getAiPersonality('wei').atkThreshold;
    let fieldWR=threshold*.75,projected=1;
    try{
      fuzzyEstimateWinRate=()=>fieldWR;
      _aiEstimateSiegeWinRate=units=>{
        if(units.some(isUnitOnWater))throw Error('water in siege estimate');
        return projected;
      };
      const waits=[];
      const tryOrder=()=>{
        _aiTrySiege(a,city.id,'wei');
        waits.push([G.turn,a.status,a._aiHaltTurn??null,a._siegeTurnCount??0]);
      };
      stage(def,a,shield);
      tryOrder();G.turn+=4;tryOrder();G.turn++;tryOrder();
      // The discounted threshold no longer applies once the blockade starts.
      fieldWR=1;a._siegeTurnCount=3;tryOrder();
      a.status='halt';a.siegeTarget=null;a._siegeTurnCount=0;
      projected=0;tryOrder();G.turn++;tryOrder();
      const oldTerrain=neighbors.map(p=>HEX_TERRAIN[hkey(...at(p))]);
      for(const p of neighbors) HEX_TERRAIN[hkey(...at(p))]='water';
      stage(a,def);
      delete a._aiHaltTurn;tryOrder();G.turn++;tryOrder();
      neighbors.forEach((p,i)=>{HEX_TERRAIN[hkey(...at(p))]=oldTerrain[i];});
      const neutral=[];
      for(const status of ['neutral','owned']){
        city.fac=status==='owned'?'wei':'shu';
        G.diplo['shu-wei'].status=G.diplo['wei-shu'].status='neutral';
        Object.assign(a,{status:'siege',siegeTarget:city.id,_siegeTurnCount:5,_aiTarget:city.id});
        aiDoSiege('wei');
        neutral.push([a.status,a.siegeTarget,a._aiTarget,a._siegeTurnCount,_battleReports.length]);
      }
      city.fac='shu';
      G.diplo['shu-wei'].status=G.diplo['wei-shu'].status='enemy';
      Object.assign(a,{status:'siege',siegeTarget:city.id});
      const rows=[];
      for(const [decay,rate,aid] of [[.69,.35,'none'],[.7,.19,'none'],[.7,.51,'none'],[.7,.35,'near'],[.7,.35,'far'],[.7,.35,'other'],[.7,.35,'stopped'],[.7,.35,'none'],[.71,.8,'near']]){
        stage(def,a,...(aid==='none'?[]:[ally]));
        _aiBattleProcessedThisTurn.clear();
        Object.assign(ally,{_aiTarget:aid==='other'?'xuchang':'chengdu',status:aid==='stopped'?'halt':'march',
          hexPath:Array(calcUnitAP(ally)*3+(aid==='far'?1:0)).fill(inside)});
        city.siegeDecay=decay;fieldWR=rate;
        const calls=[];
        // Refuse at the dispatch boundary. The defender must roll back to the city.
        aiInitiateBattle=(u,t,key,origins)=>{
          calls.push([u===def,origins.get(def),hexDist(q,r,u.hq,u.hr)]);
          return false;
        };
        aiDefenderDecision('shu');
        rows.push([calls,def.hq===q&&def.hr===r&&def.status==='garrison',_battleReports.length]);
      }
      return {waits,neutral,rows};
    }finally{[fuzzyEstimateWinRate,_aiEstimateSiegeWinRate,aiInitiateBattle]=orig;}
  });
  console.log(JSON.stringify(data));
  assert.deepEqual(data.waits,[[12,'halt',12,0],[16,'halt',12,0],[17,'siege',null,0],[17,'siege',null,3],
    [17,'halt',17,0],[18,'halt',17,0],[18,'halt',18,0],[19,'halt',18,0]]);
  assert.deepEqual(data.neutral,Array(2).fill(['halt',null,null,0,0]));
  assert.deepEqual(data.rows,[null,null,null,null,1,1,1,1,0].map(d=>[d===null?[]:[[true,'chengdu',d]],true,0]));
});
module.exports={run};
