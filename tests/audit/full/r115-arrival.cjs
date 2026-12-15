'use strict';
const assert=require('node:assert/strict');
const {battleCase}=require('../r20-battle-fixture.cjs');
const run=battleCase('r115-arrival',async page=>{
  const result=await page.evaluate(async()=>{
    G.playerFac=G.selFac='caocao';
    initGame('190');
    const {roll}=battleFixture;
    roll(.99);
    const member=G.genPendingPool.find(p=>p.minTurn===37&&!getFactionDef(p._pendingFac)?.declared);
    if(!member)throw Error('missing 190 turn 37 arrival');
    const {name,_pendingFac:fid}=member;
    const ruler=getFactionDef(fid).ruler;
    G.turn=36;
    const events=rollEventsV2,ai=runAI;
    try{
      runAI=async()=>{};
      rollEventsV2=()=>{};
      if(!await saveToSlot(1)||!await loadFromSlot(1))throw Error('before arrival');
      _fastForward=true;
      await nextTurn();
      const read=()=>[G.generals[fid].filter(g=>g.name===name).length,G.genJoinTurn[name],G.genOrigFac[name],
        G.genPendingPool.filter(g=>g.name===name).length,
        G.genChronicle[name].filter(e=>e.text?.includes('迎来新锐')).map(e=>[e.turn,e.text])];
      const first=read();
      if(!await saveToSlot(1)||!await loadFromSlot(1))throw Error('after arrival');
      _fastForward=true;
      await nextTurn();
      return {name,fid,ruler,first,later:read(),turn:G.turn};
    }finally{_fastForward=false;runAI=ai;rollEventsV2=events;}
  });
  console.log(JSON.stringify(result));
  const {name,fid,ruler,first,later,turn}=result;
  assert.ok(ruler);
  assert.equal(turn,38);
  assert.deepEqual(first,[1,37,fid,0,[[37,ruler+'迎来新锐——'+name+'前来效力。']]]);
  assert.deepEqual(later,first);
});
module.exports={run};
