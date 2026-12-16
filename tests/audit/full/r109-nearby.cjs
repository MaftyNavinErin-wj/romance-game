'use strict';
const assert=require('node:assert/strict');
const {battleCase}=require('../r20-battle-fixture.cjs');
const run=battleCase('r109-nearby',async page=>{
  for(const [home,target] of [['chengdu','luocheng'],['hefei','shouchun']]){
    for(const status of ['garrison','halt']){
      const result=await page.evaluate(async([home,target,status])=>{
        G.playerFac=G.selFac='wu';
        initGame('214');
        const {army,stage,roll,at}=battleFixture;
        const {q,r}=CITY_MAP[target],base=CITY_MAP[home];
        G.diplo['wei-shu'].status=G.diplo['shu-wei'].status='enemy';
        G.cities[home].fac='wei';
        const c=Object.assign(G.cities[target],{fac:'shu',garrison:50,morale:80,siegeDecay:.9});
        const pos=hexNeighbors(q,r).find(p=>!HEX_CITY[hkey(...at(p))]&&!isWaterHex(...at(p))&&getHexMoveCost(...at(p),'heavy')<999);
        const front=army('wei','张辽',6000,{pos,status:'siege',siegeTarget:c.id,_siegeTurnCount:3});
        const reserve=army('wei','曹仁',4500,{pos:{col:base.q,row:base.r},status,movePath:[home]});
        stage(front,reserve);
        roll(.99);
        aiDoSiege('wei');
        const report=_battleReports[0];
        const read=()=>[G.cities[target].fac,...[front,reserve].map(u=>{
          const live=G.units.find(x=>x.id===u.id);
          return [getUnitNodeId(live),live.status,getUnitTroops(live)];
        })];
        const now=read();
        if(!report||report.atkFac!=='wei'||report.defFac!=='shu')throw Error('unexpected report');
        _battleReports.length=0;
        _pendingBattleAnimations.length=0;
        if(!await saveToSlot(1)||!await loadFromSlot(1))throw Error('save/load');
        return {distance:hexDist(q,r,base.q,base.r),now,reload:read(),troops:report.atkTroops,lost:report.atkLost};
      },[home,target,status]);
      console.log(home,status,JSON.stringify(result));
      assert.equal(result.distance,home==='chengdu'?2:1);
      assert.equal(result.troops,10500);
      assert.deepEqual(result.now,result.reload);
      assert.equal(result.now[0],'wei');
      assert.deepEqual(result.now[1].slice(0,2),[target,'garrison']);
      assert.deepEqual(result.now[2].slice(0,2),[home,'garrison']);
      assert.equal(result.lost,10500-result.now[1][2]-result.now[2][2]);
      assert.ok(result.now[2][2]<4500);
    }
  }
  for(const retaken of [true,false]){
    const contact=await page.evaluate(async retaken=>{
      G.playerFac=G.selFac='wu';
      initGame('214');
      const {army,stage,roll,at}=battleFixture;
      const {q,r}=CITY_MAP.chengdu;
      const pos=hexNeighbors(q,r).find(p=>!HEX_CITY[hkey(...at(p))]&&!isWaterHex(...at(p))&&getHexMoveCost(...at(p),'heavy')<999);
      const enemy=hexNeighbors(...at(pos)).find(p=>!HEX_CITY[hkey(...at(p))]&&!isWaterHex(...at(p))&&getHexMoveCost(...at(p),'heavy')<999);
      const rebel=army('rebel','叛军',2500,{pos,status:'siege',siegeTarget:'chengdu',rebelOrigin:'chengdu',_siegeTurnCount:1});
      const rival=army('wei','张辽',8000,{pos:enemy,status:'halt',_aiRole:'attack'});
      if(!retaken){
        Object.assign(rebel,{status:'march',siegeTarget:null,_siegeTurnCount:0,hexPath:[enemy]});
      }
      stage(rebel,rival);
      roll(.99);
      G.turn=22;
      const ai=runAI,events=rollEventsV2,fight=aiInitiateBattle;
      let battles=0;
      try{
        _fastForward=true;
        runAI=async()=>{if(retaken)_triggerMajorRebellion(G.cities.chengdu);};
        rollEventsV2=()=>{};
        aiInitiateBattle=(u,...args)=>{if(u===rebel)battles++;return fight(u,...args);};
        await nextTurn();
        return [G.turn,battles,G.cities.chengdu.fac,rebel.siegeTarget||null,getUnitNodeId(rebel),
          _aiBattleProcessedThisTurn.has(rebel.id),_aiBattleProcessedThisTurn.has(rival.id)];
      }finally{_fastForward=false;runAI=ai;rollEventsV2=events;aiInitiateBattle=fight;}
    },retaken);
    console.log('contact',JSON.stringify(contact));
    if(retaken)assert.deepEqual(contact,[23,0,'rebel',null,'chengdu',false,false]);
    else assert.deepEqual(contact,[23,1,'shu',null,null,true,true]);
    }
  });
  module.exports={run};
