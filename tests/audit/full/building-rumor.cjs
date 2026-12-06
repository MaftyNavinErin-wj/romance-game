'use strict';
const assert = require('node:assert/strict');
const {launchGame} = require('../../visual_common');
async function start(page) {
  await page.locator('#titleScreen .primary').click();
  await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
  await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
  if(await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
}
async function building() {
  const {page,browser} = await launchGame('state_audit');
  try {
    await start(page);
    const site = await page.evaluate(()=>{
      const options = Object.values(G.cities).filter(c=>c.fac==='wei'&&c.pop>=100000).map(c=>{
        const slots=getCityStats(c.tags).slots, n=Object.keys(c.buildings).length;
        const tags=[...c.tags,...(_canBuildTradePost(c.id)?['_tradepost']:[])];
        const open=Object.keys(BLDS).filter(k=>!c.buildings[k]&&(!BLDS[k].restrict.length||BLDS[k].restrict.some(t=>tags.includes(t))));
        return {id:c.id,name:c.name,n,slots,prep:slots-n-1,open};
      }).filter(s=>s.prep>=0&&s.open.length>=s.prep+2).sort((a,b)=>a.prep-b.prep);
      const s=options[0];
      if(!s) throw Error('No qualifying city');
      selCity(s.id);
      return s;
    });
    const click=k=>page.locator('[onclick="buildBld(\''+site.id+'\',\''+k+'\')"]').click();
    const state=()=>page.evaluate(id=>{
      const c=G.cities[id],r=G.factions.wei.res;
      return {display:[...document.querySelectorAll('#rightContent .sec')].find(x=>x.textContent.includes('基建'))?.innerText,
        n:Object.keys(c.buildings).length,queue:c.buildQueue.map(e=>e.id),gold:r.gold,wood:r.wood,iron:r.iron};
    },site.id);
    const settle=()=>page.evaluate(id=>{
      const c=G.cities[id], steps=Math.max(0,...c.buildQueue.map(x=>x.turnsLeft));
      for(let i=0;i<steps;i++) processBuildQueues();
      renderRight();
    },site.id);
    for(const k of site.open.slice(0,site.prep)){await click(k);await settle();}
    const before=await state(), [first,second]=site.open.slice(site.prep);
    await click(first); const one=await state();
    await click(second); const two=await state();
    await page.locator('[onclick="switchTab(\'stats\')"]').click();
    await page.locator('#btnFastForward').click();
    await page.waitForFunction(()=>G.turn===6&&!_fastForward);
    await page.evaluate(id=>selCity(id),site.id);
    const over=await state();
    console.log('parallel building',JSON.stringify({site,before,one,two,over}));
    assert.equal(before.n,site.slots-1);assert.deepEqual(two,one);assert.ok(one.display.includes("1/1槽"));assert.equal(over.n,site.slots);
    return {site,first,second};
  }finally{await browser.close();}
}
async function sequential({site,first,second}){
  const {page,browser}=await launchGame('state_audit');
  try{
    await start(page); await page.evaluate(id=>selCity(id),site.id);
    const click=k=>page.locator('[onclick="buildBld(\''+site.id+'\',\''+k+'\')"]').click();
    for(const k of [...site.open.slice(0,site.prep),first]){
      await click(k);
      await page.evaluate(id=>{
        const c=G.cities[id],n=Math.max(0,...c.buildQueue.map(q=>q.turnsLeft));
        for(let i=0;i<n;i++)processBuildQueues();renderRight();
      },site.id);
    }
    const snapshot=()=>page.evaluate(id=>({n:Object.keys(G.cities[id].buildings).length,queue:G.cities[id].buildQueue.length,gold:G.factions.wei.res.gold,wood:G.factions.wei.res.wood,iron:G.factions.wei.res.iron}),site.id);
    const before=await snapshot();await click(second);const after=await snapshot();
    assert.deepEqual(after,before);assert.equal(after.n,site.slots);
    await click(first);
    const upgrade = await snapshot();
    assert.equal(upgrade.n, site.slots);
    assert.equal(upgrade.queue, 1);
    assert.ok(upgrade.gold < after.gold);
    const settlement = await page.evaluate(({ id, first, second }) => {
      const c = G.cities[id];
      const res = { ...G.factions.wei.res };
      const upgrading = countUsedBuildingSlots(c);
      c._lastBuildFac = 'wei';
      c.fac = 'shu';
      processBuildQueues();
      const abandoned = { occupied: countUsedBuildingSlots(c), queue: c.buildQueue.length, res: G.factions.wei.res };
      c.buildQueue.push({id: second, targetLevel: 1, turnsLeft: 1, totalTurns: 1});
      const legacyReserved = countUsedBuildingSlots(c);
      processBuildQueues();
      return { upgrading, abandoned, res, legacyReserved, legacyCompleted: countUsedBuildingSlots(c), level: c.buildings[first] };
    }, {id: site.id, first, second});
    assert.equal(settlement.upgrading, site.slots);
    assert.equal(settlement.abandoned.occupied, site.slots);
    assert.equal(settlement.abandoned.queue, 0);
    assert.deepEqual(settlement.abandoned.res, settlement.res);
    assert.equal(settlement.legacyReserved, site.slots + 1);
    assert.equal(settlement.legacyCompleted, site.slots + 1);
    assert.equal(settlement.level, 1);
    console.log('sequential building',JSON.stringify({before,after,upgrade,settlement}));
  }finally{await browser.close();}
}
async function rumor(){
  const {page,browser}=await launchGame('state_audit');
  try{
    await start(page);
    const result=await page.evaluate(()=>{
      const actor='shu',target='wu';
      const cities=Object.values(G.cities).filter(c=>c.fac===target),city=cities[0];
      const act={type:'scheme_rumor',target,city:city.id};
      const read=()=>({gold:G.factions[actor].res.gold,cd:G.strategyCD[actor].rumor,morale:city.morale,count:Object.values(G.cities).filter(c=>c.fac===target).length});
      const run=()=>{const r=executeClaudeActions(actor,[act]);return {executed:r.executed,skipped:r.skipped,errors:r.errors};};
      const before=read(),random=Math.random;let ok;
      try{Math.random=()=>0;ok=run();}finally{Math.random=random;}
      const valid=read();
      G.strategyCD[actor].rumor=0;
      for(const c of cities)c.fac='wei';
      const empty=read(),first=run(),afterFirst=read(),retry=run(),afterRetry=read();
      return {city:city.name,before,ok,valid,empty,first,afterFirst,retry,afterRetry};
    });
    await page.locator('[onclick="switchTab(\'scheme\')"]').click();
    const playerRead=()=>page.evaluate(()=>({gold:G.factions.wei.res.gold,cd:G.strategyCD.wei.rumor,option:document.querySelector('#rum-city-wu').selectedOptions[0].textContent}));
    const playerBefore=await playerRead();await page.locator('[onclick^="stratRumor(\'wu\'"]').click();const playerAfter=await playerRead();
    console.log('rumor',JSON.stringify({result,playerBefore,playerAfter}));
    assert.equal(result.ok.executed,1);assert.equal(result.valid.morale,result.before.morale-20);assert.equal(result.first.skipped,1);assert.equal(result.retry.skipped,1);
    assert.deepEqual(result.afterFirst,result.empty);assert.deepEqual(result.afterRetry,result.empty);assert.equal(result.afterRetry.cd,0);assert.deepEqual(playerBefore,playerAfter);
  }finally{await browser.close();}
}
(async()=>{const work=await Promise.allSettled([building().then(sequential), rumor()]);for(const r of work)if(r.status==='rejected'){console.error(r.reason);process.exitCode=1;}})();
