'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

async function main() {
  const { browser, page } = await launchGame('siege_defender_challenge');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.locator('#titleScreen .primary').click();
    await page.locator("[onclick=\"onScenarioSelect('214')\"]").click();
    await page.locator("[onclick=\"startAs('wei','214')\"]").click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();

    const target = await page.evaluate(() => {
      const attacker = G.units.find(unit => unit.fac === 'wei');
      const defender = G.units.find(unit => unit.squads[0]?.genName === '赵云');
      const { q, r } = CITY_MAP.hanzhong;
      const territory = _buildTerritoryMap();
      const outside = hexNeighbors(q, r).find(({ col, row }) =>
        territory[hkey(col, row)]?.fac === 'shu' && !HEX_CITY[hkey(col, row)]);
      Object.assign(attacker, { hq: outside.col, hr: outside.row, status: 'halt' });
      Object.assign(defender, { hq: q, hr: r, _noSupplyTurns: 1 });
      G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
      G.fog.wei[hkey(q, r)] = FOG_VISIBLE;
      Math.random = () => 0;
      const def = EVENT_DEFS.find(event => event.id === 'enemy_starving');
      const ctx = def.condition('wei');
      if (!ctx || ctx.enemyUnit !== defender) throw new Error('Expected Zhao Yun at Hanzhong');
      G._eventQueue.push({ def, fid: 'wei', ctx: { ...ctx, fid: 'wei' }, forPlayer: true });
      _popEventQueue();
      return defender.squads[0].genName;
    });

    await page.locator('#eventModal').getByText('② 趁虚进攻', { exact: true }).click();
    assert.deepEqual(errors, []);
    await page.locator('#battleConfirmModal').waitFor();
    const banner = await page.locator('#bcDuelArea').innerText();
    assert.ok(banner.includes(target) && banner.includes('出城叫阵') && banner.includes('迎战概率'), banner);
    assert.deepEqual(await page.evaluate(() => [G._pendingEvent, G._eventCooldown.enemy_starving]), [null, 8]);
    await page.locator('#bcBtnFight').click();
    await page.locator('#battleModal').waitFor({ timeout: 20000 });
    const report = await page.evaluate(() => ({
      accepted: _currentBattleReport.activeDuel?.accepted,
      challenger: _currentBattleReport.activeDuel?.atkName,
      battles: G.logs.filter(entry => entry.msg.includes('【汉中】攻城战')).length,
    }));
    assert.deepEqual(report, { accepted: true, challenger: target, battles: 1 });
    assert.deepEqual(errors, []);
    console.log('PASS 214 魏：赵云在汉中叫阵，玩家点击攻城，获得一份含实际单挑的战报。');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
