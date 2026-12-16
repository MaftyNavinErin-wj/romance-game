'use strict';
// Confirm the fast-forward consumer handles a static ambush exactly once.
const assert=require('node:assert/strict');
const {isolated}=require('./local-dom.cjs');
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r129-static-ambush',async page=>{
  const result=await page.evaluate(async()=>{
    const {army,stage,field,roll}=battleFixture;
    const adjacent=hexNeighbors(field.col,field.row)[0];
    const victim=army('wei','张辽',6000);
    const foe=army('shu','魏延',3500,{pos:adjacent,status:'ambush'});
    stage(victim,foe);
    G.diplo['wei-shu'].status=G.diplo['shu-wei'].status='enemy';
    runAI=async()=>{};
    processReinforcement=rollEventsV2=()=>{};
    roll(.99);
    const original=resolveAmbush, drain=_drainPendingBattleAnimations;
    let count=0;
    const consumed=[];
    resolveAmbush=(...args)=>{count++;return original(...args);};
    _drainPendingBattleAnimations=(...args)=>{
      consumed.push([_fastForward,..._pendingBattleAnimations.map(a=>a.kind)]);
      return drain(...args);
    };
    const before=G.turn;
    await fastForwardTurns(1);
    const fast=[G.turn-before,count,_pendingBattleAnimations.length,_battleReports.length,foe.status];
    _deserializeG(_serializeG());
    await nextTurn();
    return {fast,consumed,normal:[G.turn-before,count,_pendingBattleAnimations.length,_battleReports.length]};
  });
  console.log(result);
  assert.deepEqual(result,{fast:[1,1,0,0,'halt'],consumed:[[true,'ambush']],normal:[2,1,0,0]});
});
assert.ok(process.permission && !process.permission.has('child') && !process.permission.has('fs.write'));
require('node:net').Socket.prototype.connect=()=>{throw Error('offline')};
run(isolated).catch(e=>{console.error(e);process.exitCode=1;});
