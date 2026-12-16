'use strict';
const assert=require('node:assert/strict');
const {battleCase}=require('../r20-battle-fixture.cjs');

const run=battleCase('r106-shore',async page=>{
  for(const mode of ['water','hold','attack','mixed']){
    const out=await page.evaluate(async mode=>{
      G.playerFac=G.selFac='wei';
      initGame('214');
      const {army,stage,at,roll}=battleFixture;
      const ring=c=>{
        const {q,r}=CITY_MAP[c.id];
        return hexNeighbors(q,r).filter(p=>!HEX_CITY[hkey(...at(p))] && getHexMoveCost(...at(p),'heavy')<999);
      };
      const wet=p=>isWaterHex(...at(p));
      const city=Object.values(G.cities).find(c=>c.fac==='wu'&&ring(c).some(wet)&&ring(c).some(p=>!wet(p)));
      const {q,r}=CITY_MAP[city.id];
      G.diplo['wei-wu'].status=G.diplo['wu-wei'].status='enemy';
      Object.assign(city,{garrison:50,morale:80,siegeDecay:.9});
      const march=(name,pos)=>army('wei',name,8000,{pos,status:'march',hexPath:[{col:q,row:r}],movePath:[city.id]});
      const sea=march('曹仁',ring(city).find(wet)),land=march('张辽',ring(city).find(p=>!wet(p)));
      const units=mode==='water'?[sea]:mode==='mixed'?[sea,land]:[land];
      stage(...units);
      G.turn=22;
      roll(.99);
      const ai=runAI,events=rollEventsV2,anim=_playSiegeBattleAnim;
      try{
        runAI=async()=>{};
        rollEventsV2=()=>{};
        _playSiegeBattleAnim=async()=>{};
        await nextTurn();
        const modal=()=>document.getElementById('siegeArrivalModal');
        const read=()=>units.map(u=>{
          const live=G.units.find(x=>x.id===u.id);
          return [live.status,isUnitOnWater(live),live.siegeTarget||null,getUnitTroops(live)];
        });
        const first=read();
        const opened=!!modal();
        if(!await saveToSlot(1)||!await loadFromSlot(1))throw Error('save/load');
        const reload=read();
        const pending=_pendingSiegeArrival?.cityId||null;
        if(pending&&!modal())await nextTurn();
        const participants=modal()?._ctx.attackers.map(u=>u.squads[0].genName);
        if(mode!=='water'){
          if(!modal())throw Error('missing arrival '+JSON.stringify({first,reload,pending,opened}));
          const button=modal().querySelectorAll('button')[mode==='hold'?1:0];
          button.click();
          await Promise.resolve();
          button.click();
        }
        const reports=[..._battleReports,...(_currentBattleReport?[_currentBattleReport]:[])];
        return {turn:G.turn,id:city.id,opened,first,reload,pending,participants,after:read(),
          reports:reports.map(r=>[r.playerWasAttacker,r._siegeAftermathCityId,r.atkTroops,r.atkLost]),
          owner:G.cities[city.id].fac,stillOpen:!!modal()||!!_pendingSiegeArrival};
      }finally{runAI=ai;rollEventsV2=events;_playSiegeBattleAnim=anim;}
    },mode);
    console.log(mode,JSON.stringify(out));
    assert.equal(out.turn,23);
    assert.equal(out.opened,mode!=='water');
    assert.deepEqual(out.first,out.reload);
    assert.equal(out.pending,mode==='water'?null:out.id);
    assert.equal(out.stillOpen,false);
    if(mode==='water'||mode==='mixed')assert.deepEqual(out.first[0],['halt',true,null,8000]);
    if(mode!=='water')assert.deepEqual(out.first.at(-1),['siege',false,out.id,8000]);
    if(mode==='hold'||mode==='water'){
      assert.deepEqual(out.after,out.first);
      assert.equal(out.owner,'wu');
      assert.deepEqual(out.reports,[]);
    }else{
      assert.equal(out.owner,'wei');
      assert.equal(out.after.at(-1)[0],'garrison');
      // Characterize existing R46 support behavior without deciding the pending rule.
      assert.deepEqual(out.participants,mode==='mixed'?['曹仁','张辽']:['张辽']);
      if(mode==='mixed')assert.deepEqual(out.after[0].slice(0,3),['halt',true,null]);
      const lost=out.after.reduce((sum,u)=>sum+8000-u[3],0);
      assert.ok(lost>0);
      assert.deepEqual(out.reports,[[true,out.id,out.participants.length*8000,lost]]);
      const close=page.locator('#battleModal button[onclick="closeBattleModal()"]');
      await close.waitFor({timeout:10000});
      await close.click();
      await page.locator("#genericModal button[onclick=\"_onSiegeAftermath('"+out.id+"','wei','pacify')\"]").click();
      assert.equal(await page.evaluate(()=>G._pendingSiegeAftermath?.length||0),0);
    }
  }
});
module.exports={run};
