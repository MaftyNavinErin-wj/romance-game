'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r27-pending-recruit-restore');
  try {
    await start214ShuDirect(page);
    const data=await page.evaluate(async()=>{
      // Model a save spanning a recruit date, with role history already recorded.
      const pg=G.genPendingPool.find(g=>g._pendingFac==='shu')||G.genPendingPool[0];
      const name=pg.name,fid=pg._pendingFac;
      const resident=G.generals[fid][0];
      pg.minTurn=G.turn+1;
      G.genPendingPool.push({...resident,minTurn:pg.minTurn,_pendingFac:fid},{...pg,_pendingFac:'removedFac'});
      G.genChronicle[name]=['前史'];
      G.genStatExp[name]={com:5,war:4,int:3,pol:2,cha:1};
      G.genFactionMod[name]=2;
      if(!await saveToSlot(1)||!await loadFromSlot(1))throw Error('slot');
      runAI=async()=>{};
      await fastForwardTurns(1);
      return [G.turn,G.generals[fid].filter(g=>g.name===name).length,
        G.generals[fid].filter(g=>g.name===resident.name).length,
        G.genChronicle[name].includes('前史'),G.genStatExp[name].com,G.genJoinTurn[name],
        G.genPendingPool.some(g=>g.name===name),G.genOrigFac[name]===fid];
    });
    assert.deepEqual(data,[2,1,1,true,5,2,false,true]);
    console.log('PASS r27-pending-recruit-restore');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
