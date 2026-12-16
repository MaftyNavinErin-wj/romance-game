'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r31-debut');
  try{
    await start214ShuDirect(page);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    const result=await page.evaluate(async()=>{
      const saved={runAI,rollEventsV2,sleep};
      const slot=async()=>{
        if(!await saveToSlot(2)||!await loadFromSlot(2))throw Error('slot roundtrip');
      };
      try{
        runAI=async()=>{};rollEventsV2=()=>{};sleep=async()=>{};
        const pg=G.genPendingPool.find(g=>g._pendingFac==='shu')||G.genPendingPool[0];
        const {name,_pendingFac:fid}=pg;
        const start=G.turn;
        pg.minTurn=start+2;
        // Existing progress in a pre-debut save must survive initialization.
        const baseline={com:pg.com,war:pg.war,int:pg.int,pol:pg.pol-1};
        G.genStatBase[name]={...baseline};
        G.genAptExp[name]={heavy:3};
        G.genStatExp[name]={com:1,war:2,int:3,pol:4};
        const state=()=>[G.turn-start,G.genPendingPool.filter(g=>g.name===name).length,
          Object.values(G.generals).flat().filter(g=>g.name===name).length];
        await nextTurn();
        await slot();
        const before=state();
        await nextTurn();
        const at=state();
        const record=()=>[G.genJoinTurn[name]-start,G.genOrigFac[name]===fid,
          G.genLoyalty[name]===G.loyaltyAccum[name],G.genStatBase[name].pol===baseline.pol,
          G.genAptExp[name].heavy,G.genStatExp[name].pol,G.genChronicle[name].length];
        const first=record();
        await slot();
        const reloaded=record();
        await nextTurn();
        return {name,before,at,first,reloaded,after:state(),futureDeath:G.genNaturalDeathTurn[name]>G.turn,
          hasRecord:G.generals[fid].some(g=>g.name===name),unrepeated:first[6]===G.genChronicle[name].length};
      }finally{runAI=saved.runAI;rollEventsV2=saved.rollEventsV2;sleep=saved.sleep;}
    });
    assert.deepEqual(result.before,[1,1,0]);
    assert.deepEqual(result.at,[2,0,1]);
    assert.deepEqual(result.first.slice(0,6),[2,true,true,true,3,4]);
    assert.ok(result.first[6]>0);
    assert.deepEqual(result.reloaded,result.first);
    assert.deepEqual(result.after,[3,0,1]);
    assert.ok(result.hasRecord && result.unrepeated && result.futureDeath);
    assert.deepEqual(errors,[]);
    console.log('PASS r31-debut',JSON.stringify(result));
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
