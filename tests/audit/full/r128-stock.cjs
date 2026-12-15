'use strict';
const assert=require('node:assert/strict');
const {battleCase}=require('../r20-battle-fixture.cjs');
const run=battleCase('r128-stock',async page=>{
  const results=await page.evaluate(async()=>{
    const keys=['wood','iron','horses'];
    const stock=()=>G.factions.shu.res;
    const snapshot=()=>keys.map(k=>stock()[k]);
    G.playerFac=G.selFac='shu';
    initGame('214');
    // City population quality is randomized at startup. Compare the same world.
    const initial=_serializeG();
    const init=n=>{
      _deserializeG(initial);
      for(const k of keys)stock()[k]=n;
      stock().gold=2000;
      for(const id of ['shu-wu','wu-shu'])G.diplo[id]={status:'neutral',rel:50};
    };
    const rows=[];
    for(const [n,buy] of [[100,false],[99998,false],[99999,false],[99999,true],[3000000000,true]]){
      init(n);
      if(buy){
        switchTab('dip');
        const button=document.querySelector(`button[onclick="diploTrade('wu','wood')"]`);
        if(!button||button.disabled)throw Error('wood offer');
        button.click();
        button.click();
      }
      const trade=[stock().gold,G.diplo['shu-wu'].rel,G._tradeCD?.shu_wu??0];
      const before=snapshot();
      if(!await saveToSlot(1)||!await loadFromSlot(1))throw Error('round trip');
      const loaded=snapshot();
      processFacEconomy();
      const produced=snapshot().map((v,i)=>v-loaded[i]);
      const settled=snapshot();
      _deserializeG(_serializeG());
      rows.push({n,buy,before,trade,loaded,produced,settled,restored:snapshot()});
    }
    const turnTotals=[];
    for(const buy of [false,true]){
      init(99999);
      if(buy)diploTrade('wu','wood');
      battleFixture.roll(.65);
      await nextTurn();
      if(G.turn!==2)throw Error('turn');
      turnTotals.push(snapshot());
    }
    init(100);
    const trader=EVENT_DEFS.find(e=>e.id==='horse_trader');
    const purchases=trader.choices({fid:'shu'});
    stock().horses=99999;
    purchases[0].effect();
    const large=stock().horses;
    purchases[1].effect();
    const small=stock().horses;
    init(Number.MAX_SAFE_INTEGER-1);
    diploTrade('wu','wood');
    if(stock().gold!==2000||G._tradeCD?.shu_wu||G.diplo['shu-wu'].rel!==50)throw Error('unsafe trade');
    processFacEconomy();
    return {rows,large,small,limit:snapshot(),turnTotals};
  });
  console.log(JSON.stringify(results));
  const {rows,large,small,limit}=results;
  assert(rows[0].produced.every(v=>v>0));
  const [control,purchase]=results.turnTotals;
  assert.deepEqual(purchase.map((v,i)=>v-control[i]),[350,0,0]);
  for(const row of rows){
    const {n,buy,before,trade,loaded,produced,settled,restored}=row;
    assert.deepEqual(before,[n+(buy?350:0),n,n]);
    assert.deepEqual(trade,buy?[1500,52,10]:[2000,50,0]);
    assert.deepEqual(loaded,before);
    assert.deepEqual(produced,rows[0].produced);
    assert.deepEqual(restored,settled);
  }
  assert.deepEqual([large,small],[100149,100219]);
  assert.deepEqual(limit,Array(3).fill(Number.MAX_SAFE_INTEGER));
});
module.exports={run};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
