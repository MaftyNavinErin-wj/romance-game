'use strict';
// Same saved 214 Wei prisoner queue, different buttons. Diagnostic only:
// how return to the original faction should count is a design decision.
const assert=require('node:assert/strict');
const {launchGame}=require('../visual_common');
(async()=>{
  const {browser,page,consoleCollector}=await launchGame('return-rank',ctx=>
    ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:''})));
  try{
    await page.evaluate(async()=>{
      for(const id of ['titleScreen','scenarioScreen','factionSelectOverlay'])document.getElementById(id)?.remove();
      startAs('wei','214');
      G.turn=18;
      const name='于禁';
      if(seniority(name,'wei')!=='member')throw Error('unexpected original rank');
      surrenderGen(name,'wu');
      G.turn++;
      G.genLoyalty[name]=G.loyaltyAccum[name]=30;
      resolvePrisoners([name],'wei',true);
      if(!await saveToSlot(2))throw Error('save failed');
    });
    for(const choice of ['release','surrender']){
      await page.evaluate(async()=>{
        if(!await loadFromSlot(2))throw Error('load failed');
        Math.random=()=>0;
      });
      await page.locator('#prisonerModal button[onclick*="'+choice+'"]').click({timeout:5000});
      const result=await page.evaluate(()=>{
        G.turn++;
        const name='于禁',fid='wei';
        const appointed=setPrefect('xuchang',name);
        const affected=G.generals.wei.flatMap(g=>(G.genFactionModLog[g.name]||[])
          .filter(x=>x.turn===G.turn && x.event==='降将任太守').map(x=>[g.name,x.delta]));
        return {owners:getScenarioFactions().filter(f=>hasFacGen(f,name)),appointed,
          seniority:seniority(name,fid),affected};
      });
      console.log(choice,JSON.stringify(result));
      assert.deepEqual(result.owners,['wei']);
      assert.ok(result.appointed);
    }
    consoleCollector.assertClean();
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
