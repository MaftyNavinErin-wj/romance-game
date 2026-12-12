'use strict';
const assert = require('node:assert/strict');
const {launchGame,start214ShuDirect} = require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r12-scenario-guards');
  try {
    await start214ShuDirect(page);
    const data=await page.evaluate(async()=>{
      function check(ok,label){ if(!ok) throw Error(label); }
      const results=[];
      for (const id of ['214','190','214']){
        G.playerFac=id==='214'?'shu':'caocao';
        initGame(id);
        const active=getScenarioFactions(), playable=getPlayableFactions();
        check(playable.length&&playable.includes(G.playerFac),'player missing '+id);
        const other=id==='214'?'caocao':'shu';
        check(!isPlayableFaction(other)&&!getFactionIdentity(other),'previous faction leaked');
        for(const f of active){
          check(isPlayableFaction(f)===playable.includes(f),f+' playable');
          check(getAllFactionIdentities()[f]===getFactionIdentity(f),f+' identity');
        }
        const name=Object.keys(WILD_GEN_META)[0];
        check(name&&getWildGenMeta(name)===WILD_GEN_META[name]&&!getWildGenMeta('不存在'),'wild metadata');
        const wild=getAllWildGenDefs()[0];
        check(wild&&getWildGenDef(wild.name)===wild,'wild roster');
        G.deadGenerals.add(wild.name);
        check(!getWildGenDef(wild.name)&&!getAllWildGenDefs().includes(wild),'dead in wild');
        results.push([id,active.length,playable.length,wild.name]);
      }
      return results;
    });
    console.log(data);
    assert.ok(data);
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
