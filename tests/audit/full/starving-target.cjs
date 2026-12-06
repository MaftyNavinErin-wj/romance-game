'use strict';
const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

async function check(distance, withSecondEnemy = false, decline = false) {
  const {browser, page} = await launchGame('full-audit-starving-target');
  try {
    await page.locator('#titleScreen .primary').click();
    await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
    await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
    const setup = await page.evaluate(({distance, withSecondEnemy}) => {
      const fid = G.playerFac;
      const unit = G.units.find(u => u.fac === fid);
      const enemy = G.units.find(u => u.fac === 'shu');
      const second = withSecondEnemy && G.units.find(u => u.fac === 'shu' && u.id !== enemy.id);
      const city = CITY_MAP.hanzhong;
      const tile = fogBFS(city.q, city.r, distance).map(hparse).find(p =>
        hexDist(city.q, city.r, p.col, p.row) === distance && getHexMoveCost(p.col, p.row, 'light') < 999);
      G.units = [unit, enemy];
      Object.assign(unit, {hq: city.q, hr: city.r, status: 'halt'});
      Object.assign(enemy, {hq: tile.col, hr: tile.row, status: 'halt', _noSupplyTurns: 1});
      if (withSecondEnemy) {
        const near = hexNeighbors(city.q, city.r).find(p => getHexMoveCost(p.col, p.row, 'light') < 999 &&
          hexDist(tile.col, tile.row, p.col, p.row) > 1);
        Object.assign(second, {hq: near.col, hr: near.row, status: 'halt', _noSupplyTurns: 0});
        G.units.push(second);
        G.fog[fid][hkey(near.col, near.row)] = FOG_VISIBLE;
      }
      G.fog[fid][hkey(tile.col, tile.row)] = FOG_VISIBLE;
      for (const key of ['wei-shu', 'shu-wei']) G.diplo[key] = {status:'enemy', rel:-50};
      const originalRandom = Math.random;
      let ctx;
      const def = EVENT_DEFS.find(d => d.id === 'enemy_starving');
      try { Math.random = () => 0; ctx = def.condition(fid); }
      finally { Math.random = originalRandom; }
      if (ctx) {
        ctx.fid = fid;
        G._eventQueue.push({def, fid, ctx, forPlayer:true});
        _popEventQueue();
      }
      return { offered: !!ctx, target: enemy.id, named: ctx?.enemyUnit?.id, targetGeneral: enemy.squads[0].genName,
        secondEnemy: second?.id, secondGeneral: second?.squads?.[0].genName, distance,
        sourceHex: [unit.hq,unit.hr], targetHex: [enemy.hq,enemy.hr] };
    }, {distance, withSecondEnemy});
    if (distance > 6) {
      assert.equal(setup.offered, false);
      return setup;
    }
    assert.equal(setup.named, setup.target);
    if (decline) {
      const snapshot = () => page.evaluate(() => ({
        units: G.units.map(u => ({ id: u.id, q: u.hq, r: u.hr, status: u.status,
          troops: getUnitTroops(u), watch: u._starvWatch ?? null })),
        battles: _pendingBattleConfirms.length + Number(!!_currentBattleConfirm),
        reports: _battleReports.length + Number(!!_currentBattleReport),
      }));
      const before = await snapshot();
      await page.locator('#eventModal [onclick="resolveEventChoice(2)"]').click();
      assert.deepEqual(await snapshot(), before);
      assert.equal(await page.evaluate(() => G._eventCooldown.enemy_starving), 8);
      return setup;
    }
    const choice = page.locator('#eventModal [onclick="resolveEventChoice(1)"]');
    assert.ok((await page.locator('#eventModal').innerText()).includes(setup.targetGeneral));
    const preview = await choice.innerText();
    assert.match(preview, /立即对该敌军发起攻击/);
    await choice.click();
    const result = await page.evaluate(({targetGeneral, secondGeneral}) => ({
      opponents: [_currentBattleConfirm, ..._pendingBattleConfirms].filter(Boolean).flatMap(c => c.enemySide.map(unit => unit.id)),
      battleVisible: !!document.getElementById('battleConfirmModal')?.getClientRects().length,
      targetShown: document.getElementById('battleConfirmModal')?.innerText.includes(targetGeneral) || false,
      secondShown: secondGeneral ? document.getElementById('battleConfirmModal')?.innerText.includes(secondGeneral) : undefined,
      eventCooldown: G._eventCooldown.enemy_starving,
      decisionLogs: G.logs.filter(x => x.msg.includes('敌军断粮——② 趁虚进攻')).length,
    }), setup);
    assert.equal(result.eventCooldown, 8);
    assert.equal(result.decisionLogs, 1);
    return {...setup, preview, ...result};
  } finally { await browser.close(); }
}
(async () => {
  if (process.argv.includes('--decline')) {
    await check(1, false, true);
    await check(3, true, true);
    console.log('PASS declining holds troops, positions, and battle queue at distances 1 and 3');
    return;
  }
  const results = [];
  for (const distance of [1, 3, 7]) results.push(await check(distance));
  results.push(await check(3, true));
  console.log(JSON.stringify(results, null, 2));
  const missed = results.filter(r => r.offered && !r.opponents.includes(r.target));
  assert.deepEqual(missed.map(r => ({distance:r.distance, target:r.targetGeneral, second:r.secondGeneral})), [],
    'Choosing an immediate attack must engage the enemy named in the event');
})().catch(error => { console.error(error); process.exitCode = 1; });
