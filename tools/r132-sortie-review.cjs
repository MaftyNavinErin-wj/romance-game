'use strict';
// Diagnostic only. The panel is for player-owned cities. Do not count this direct call as UI coverage.
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const {isolated}=require('./local-dom.cjs');
const assert=require('node:assert/strict');
const run=battleCase('r132-sortie-review',async page=>{
  const rows=await page.evaluate(()=>{
    const {army,stage,roll,at}=battleFixture;
    const {q:col,r:row}=CITY_MAP.chengdu;
    const front=hexNeighbors(col,row).find(p=>!HEX_CITY[hkey(...at(p))]&&
      getHexMoveCost(...at(p),'heavy')<999&&!isWaterHex(...at(p)));
    const resolve=_resolveBattleEngagement;
    try{
      return [10,12,15,80].map(start=>{
        const guard=army('shu','马超',4200,{pos:{col,row},status:'garrison'});
        const siege=army('wu','甘宁',9000,{pos:front,status:'siege',siegeTarget:'chengdu',morale:start});
        stage(guard,siege);roll(.99);
        const squad=siege.squads[0];
        let entry,settled;
        _resolveBattleEngagement=(...args)=>{
          entry=squad.morale;
          const battle=resolve(...args);
          settled=squad.morale;
          return battle;
        };
        sortieFromCity('chengdu');
        const report=_battleReports[0];
        return {start,entry,settled,after:squad.morale,alive:G.units.includes(siege)&&getUnitTroops(siege)>0,
          atkWins:report?.atkWins,wrongRestore:squad.morale>Math.min(100,settled+start-entry)};
      });
    }finally{_resolveBattleEngagement=resolve;}
  });
  assert.equal(rows.length,4);
  for(const r of rows)console.log(r.wrongRestore?'REVIEW':'CONTROL',JSON.stringify(r));
});
assert.ok(process.permission&&!process.permission.has('child')&&!process.permission.has('fs.write'));
require('node:net').Socket.prototype.connect=()=>{throw Error('offline')};
run(isolated).catch(error=>{console.error(error);process.exitCode=1;});
