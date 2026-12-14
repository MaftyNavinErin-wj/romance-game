'use strict';
const assert = require('node:assert/strict');
const {launchGame} = require('../../visual_common');
const {setup} = require('./r4-battles.cjs');

(async()=>{
  const {browser,page,consoleCollector}=await launchGame('r33-contact-guards',context=>
    context.route('https://fonts.googleapis.com/**',route=>route.fulfill({body:''})));
  try {
    await setup(page,'field');
    const result=await page.evaluate(()=>{
      const {player,enemy}=window.battleAudit;
      const side={...structuredClone(enemy),id:'support',status:'halt'};
      G.units.push(side);
      const snapshot=()=>[player.hq,player.hr,player._apRemaining,getUnitTroops(player),
        getUnitTroops(enemy),getUnitTroops(side),G.factions.wei.res.gold];
      const before=snapshot();
      enemy.status='ambush';
      const stale=issueUnitMove(player,enemy.hq,enemy.hr,null,true,enemy.id);
      const after=snapshot();
      const pending=_pendingBattleConfirms.length+Number(!!_currentBattleConfirm);
      // A caller without target ID still uses the old automatic enemy collection.
      const accepted=issueUnitMove(player,enemy.hq,enemy.hr,null,true);
      return {before,after,pending,stale,accepted};
    });
    assert.deepEqual(result.after,result.before);
    assert.equal(result.stale,false);
    assert.equal(result.pending,0);
    assert.equal(result.accepted,true);
    await page.locator('#battleConfirmModal').waitFor();
    assert.deepEqual(await page.evaluate(()=>_currentBattleConfirm.enemySide.map(u=>u.id)),['support']);
    consoleCollector.assertClean();
    console.log('PASS stale hidden ID refuses combat, automatic call selects visible support');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
