'use strict';
const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

async function check(distance, { withSecondEnemy = false, decline = false, camp = false, invalid = false, expiresBeforeFight = false, acrossSave = false, fastForward = false } = {}) {
  const {browser, page} = await launchGame('full-audit-starving-target');
  try {
    await page.locator('#titleScreen .primary').click();
    await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
    await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
    const setup = await page.evaluate(({distance, withSecondEnemy, camp}) => {
      const fid = G.playerFac;
      const unit = G.units.find(u => u.fac === fid);
      const enemy = G.units.find(u => u.fac === 'shu');
      const second = withSecondEnemy && G.units.find(u => u.fac === 'wu');
      const city = CITY_MAP.hanzhong;
      const tile = fogBFS(city.q, city.r, distance).map(hparse).find(p =>
        hexDist(city.q, city.r, p.col, p.row) === distance && getHexMoveCost(p.col, p.row, 'light') < 999);
      G.units = [unit, enemy];
      Object.assign(unit, {hq: city.q, hr: city.r, status: 'halt'});
      Object.assign(enemy, {hq: tile.col, hr: tile.row, status: camp ? 'camp' : 'halt', _noSupplyTurns: 1});
      if (withSecondEnemy) {
        const near = hexNeighbors(city.q, city.r).find(p => getHexMoveCost(p.col, p.row, 'light') < 999 &&
          hexDist(tile.col, tile.row, p.col, p.row) > 1);
        Object.assign(second, {hq: near.col, hr: near.row, status: 'halt', _noSupplyTurns: 0});
        G.units.splice(1, 0, second);
        G.fog[fid][hkey(near.col, near.row)] = FOG_VISIBLE;
      }
      G.fog[fid][hkey(tile.col, tile.row)] = FOG_VISIBLE;
      for (const key of ['wei-shu', 'shu-wei', 'wei-wu', 'wu-wei']) G.diplo[key] = {status:'enemy', rel:-50};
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
    }, {distance, withSecondEnemy, camp});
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
    if (fastForward) {
      const auto = await page.evaluate(() => {
        const evt = G._pendingEvent;
        const prevPersonality = getAiPersonality;
        getAiPersonality = () => ({diploAggro: 1});
        _fastForward = true;
        try { _autoResolvePlayerEvent(evt); }
        finally { _fastForward = false; getAiPersonality = prevPersonality; }
        return {
          target: _pendingBattleConfirms[0]?.namedBattle?.target.id,
          watch: G.units.find(u => u.fac === G.playerFac)._starvWatch?.targetId,
        };
      });
      assert.equal(auto.target, distance <= 1 ? setup.target : undefined);
      assert.equal(auto.watch, distance > 1 ? setup.target : undefined);
      return { ...setup, automatic: auto };
    }
    if (distance > 1) {
      assert.match(preview, /尚未接敌/);
      assert.equal(await choice.evaluate(el => getComputedStyle(el).pointerEvents), 'none');
      const box = await choice.boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      assert.equal(await page.locator('#eventModal').isVisible(), true);
      assert.equal(await page.locator('#battleConfirmModal').isVisible(), false);
      assert.equal(await page.evaluate(() => G._eventCooldown.enemy_starving), undefined);
      await page.locator('#eventModal [onclick="resolveEventChoice(0)"]').click();
      assert.deepEqual(await page.evaluate(() => {
        const unit = G.units.find(u => u.fac === G.playerFac);
        return { status: unit.status, target: unit._starvWatch?.targetId };
      }), { status: 'camp', target: setup.target });
      return { ...setup, preview, disabled: true };
    }
    assert.match(preview, /立即对该敌军发起攻击/);
    assert.equal(await choice.evaluate(el => getComputedStyle(el).pointerEvents), 'auto');
    const saved = acrossSave ? await page.evaluate(() => _serializeG()) : null;
    if (invalid) {
      await page.evaluate(id => { G.units = G.units.filter(u => u.id !== id); }, setup.target);
      await choice.click();
      assert.equal(await page.locator('#eventModal').isVisible(), true);
      assert.equal(await page.locator('#battleConfirmModal').isVisible(), false);
      assert.equal(await page.evaluate(() => G._eventCooldown.enemy_starving), undefined);
      return setup;
    }
    await choice.click();
    if (saved) {
      const rebound = await page.evaluate(json => {
        _deserializeG(json);
        const ctx = G._pendingEvent.ctx;
        document.getElementById('battleConfirmModal').style.display = 'none';
        return G.units.includes(ctx.unit) && G.units.includes(ctx.enemyUnit);
      }, saved);
      assert.equal(rebound, true);
      await choice.click();
    }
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
    assert.deepEqual(result.opponents, [setup.target]);
    assert.equal(result.battleVisible, true);
    assert.equal(result.targetShown, true);
    if (withSecondEnemy) assert.equal(result.secondShown, false);
    if (expiresBeforeFight) {
      await page.evaluate(id => { G.units = G.units.filter(u => u.id !== id); }, setup.target);
      await page.locator('#bcBtnFight').click();
      assert.equal(await page.locator('#battleConfirmModal').isVisible(), false);
      assert.equal(await page.evaluate(() => _battleReports.length + Number(!!_currentBattleReport)), 0);
    }
    return {...setup, preview, ...result};
  } finally { await browser.close(); }
}
(async () => {
  if (process.argv.includes('--decline')) {
    await check(1, {decline: true});
    await check(3, {withSecondEnemy: true, decline: true});
    console.log('PASS declining holds troops, positions, and battle queue at distances 1 and 3');
    return;
  }
  const results = [];
  for (const distance of [1, 3, 6, 7]) results.push(await check(distance));
  results.push(await check(3, {withSecondEnemy: true}));
  results.push(await check(1, {withSecondEnemy: true, acrossSave: true}));
  results.push(await check(1, {withSecondEnemy: true, camp: true}));
  results.push(await check(1, {withSecondEnemy: true, invalid: true}));
  results.push(await check(1, {withSecondEnemy: true, fastForward: true}));
  results.push(await check(3, {withSecondEnemy: true, fastForward: true}));
  results.push(await check(1, {withSecondEnemy: true, expiresBeforeFight: true}));
  console.log(JSON.stringify(results, null, 2));
})().catch(error => { console.error(error); process.exitCode = 1; });
