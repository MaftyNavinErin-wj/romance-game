'use strict';
const assert=require('node:assert/strict');
const {battleCase}=require('../r20-battle-fixture.cjs');
const run=battleCase('r117-disposition-load',async page=>{
  const result=await page.evaluate(()=>{
    const {army,stage}=battleFixture;
    G.playerFac=G.selFac='wei';
    initGame('214');
    const {q,r}=CITY_MAP.xuchang;
    const unit=army('wei','张辽',1900,{pos:{col:q,row:r},status:'garrison',_noSupplyTurns:2,_extraRations:2});
    Object.assign(unit.squads[0],{maxTroops:5000,_mustered:2000,_musterTarget:5000});
    stage(unit);
    const old=JSON.parse(_serializeG());
    delete old.__meta._statsHistory;
    delete old.cities.chengdu.counties;
    old.units[0]._siegeDebuff=.75;
    old.units[0]._extraRations=6;
    old._pendingSiegeAftermath='xuchang';
    const read=()=>{
      const u=G.units[0],s=u.squads[0];
      return [u._extraRations,'_siegeDebuff' in u,G._pendingSiegeAftermath,
        s.troops,s._mustered,s._musterTarget,_statsHistory.length];
    };
    _deserializeG(JSON.stringify(old));
    const first=read();
    _deserializeG(_serializeG());
    const second=read();
    G.cities.xuchang.fac='shu';
    processMuster();
    const lost=read();
    const empty=JSON.parse(_serializeG());
    empty.units=[];
    const cases=[];
    for(const [owner,queue] of [['wei',['xuchang']],['shu',['xuchang']],['shu',['xuchang','luoyang']]]){
      closeModal();
      empty.cities.xuchang.fac=owner;
      empty.cities.luoyang.fac='wei';
      empty._pendingSiegeAftermath=queue;
      _deserializeG(JSON.stringify(empty));
      const before=[G.cities.xuchang.pop,G.cities.xuchang.morale,G.factions.wei.res.gold];
      const current=G._pendingSiegeAftermath?.slice()??null;
      if(owner==='shu')_onSiegeAftermath('xuchang','wei','loot');
      const record=()=>[G.cities.xuchang.pop,G.cities.xuchang.morale,G.factions.wei.res.gold];
      const untouched=JSON.stringify(before)===JSON.stringify(record());
      if(current?.length)_onSiegeAftermath(current[0],'wei','pacify');
      cases.push([G.units.length,current,untouched,G._pendingSiegeAftermath??null]);
    }
    // Restore a live event after the last disposition, with its city rebound to the new state.
    const def=EVENT_DEFS.find(e=>e.id==='plague');
    _showEventToPlayer({def,fid:'wei',forPlayer:true,ctx:{fid:'wei',city:G.cities.luoyang,hasClinic:false}});
    _deserializeG(_serializeG());
    const pending=G._pendingEvent;
    const event=[pending?.def===def,pending?.ctx.city===G.cities.luoyang,
      document.getElementById('eventModal').style.display==='flex'];
    return {first,second,lost,cases,event};
  });
  console.log(JSON.stringify(result));
  assert.deepEqual(result.first,[2,false,['xuchang'],1900,2000,5000,0]);
  assert.deepEqual(result.second,result.first);
  assert.deepEqual(result.event,[true,true,true]);
  assert.deepEqual(result.lost,[2,false,['xuchang'],1900,null,null,0]);
  assert.deepEqual(result.cases,[[0,['xuchang'],true,null],[0,null,true,null],[0,['luoyang'],true,null]]);
});
module.exports={run};
