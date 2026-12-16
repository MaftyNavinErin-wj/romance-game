'use strict';
const assert=require('node:assert/strict');
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
// Direct fallback is not reachable through the normal non-player city panel.
const run=battleCase('r133-sortie',async page=>{
  const result=await page.evaluate(()=>{
    const {army,stage,roll,at}=battleFixture;
    const {q:col,r:row}=CITY_MAP.chengdu;
    const front=hexNeighbors(col,row).find(p=>!HEX_CITY[hkey(...at(p))]&&
      getHexMoveCost(...at(p),'heavy')<999&&!isWaterHex(...at(p)));
    const original=_resolveBattleEngagement;
    const rows=[];
    try{
      for(const start of [10,11,12,13,14,15,80,100]){
        const guard=army('shu','马超',4200,{pos:{col,row},status:'garrison'});
        const siege=army('wu','甘宁',9000,{pos:front,status:'siege',siegeTarget:'chengdu',morale:start});
        stage(guard,siege);roll(.99);
        const squad=siege.squads[0];
        let entry,settled;
        _resolveBattleEngagement=(...args)=>{
          if(squad._siegeDebuff!==true)throw Error('missing siege penalty');
          entry=squad.morale;
          const report=original(...args);
          settled=squad.morale;
          return report;
        };
        _fastForward=start===100;
        sortieFromCity('chengdu');
        rows.push([start,entry,settled,squad.morale,'_siegeDebuff' in squad,_battleReports.length]);
      }
      _fastForward=false;
      const guard=army('shu','魏延',4000,{pos:{col,row},status:'garrison'});
      const siege=army('wu','甘宁',5000,{pos:front,status:'siege',siegeTarget:'chengdu',morale:12});
      siege.squads.push({...siege.squads[0],genName:'吕蒙',morale:68});
      stage(guard,siege);
      let entry,err;
      _resolveBattleEngagement=()=>{
        entry=siege.squads.map(q=>q.morale);
        siege.squads[1].morale-=8;
        throw Error('test interruption');
      };
      try{sortieFromCity('chengdu');}catch(e){err=e.message;}
      const after=siege.squads.map(q=>[q.morale,'_siegeDebuff' in q]);
      guard.fac=G.playerFac;
      G.cities.chengdu.fac=G.playerFac;
      sortieFromCity('chengdu');
      const panel=[_currentBattleConfirm?.siegeInterdict,siege.squads.map(q=>q.morale)];
      return {rows,err,entry,after,panel};
    }finally{_resolveBattleEngagement=original;_fastForward=false;}
  });
  for(const [start,entry,settled,end,flag,count] of result.rows){
    assert.equal(entry,Math.max(10,start-5));
    assert.deepEqual([end,flag,count],[Math.min(100,settled+start-entry),false,1]);
  }
  assert.deepEqual(result.rows.slice(0,6).map(r=>r[3]),[10,11,12,13,14,15]);
  assert.deepEqual([result.err,result.entry,result.after,result.panel],
    ['test interruption',[10,63],[[12,false],[60,false]],[true,[12,60]]]);
});
module.exports={run};
