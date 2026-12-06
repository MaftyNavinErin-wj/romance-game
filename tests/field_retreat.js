'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

async function run(mode) {
  const { browser, page } = await launchGame('field_retreat');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.locator('#titleScreen .primary').click();
    await page.locator("[onclick=\"onScenarioSelect('214')\"]").click();
    await page.locator("[onclick=\"startAs('wei','214')\"]").click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
    const ids = await page.evaluate(mode => {
      const player = G.units.find(u => u.squads[0]?.genName === '曹操');
      const enemy = G.units.find(u => u.squads[0]?.genName === '赵云');
      const city = CITY_MAP.hanzhong;
      const territory = _buildTerritoryMap();
      const field = p => {
        const key = hkey(p.col, p.row);
        return !HEX_CITY[key] && territory[key]?.fac === 'shu' &&
          !['water','deep_water','coastal_water','river','impassable'].includes(HEX_TERRAIN[key]);
      };
      const first = hexNeighbors(city.q, city.r).find(field);
      const second = hexNeighbors(first.col, first.row).find(field);
      Object.assign(player, { hq: first.col, hr: first.row, status: 'halt' });
      Object.assign(enemy, { hq: second.col, hr: second.row, status: 'halt' });
      if (mode === 'city') Object.assign(enemy, { hq: city.q, hr: city.r, status: 'garrison' });
      player.squads.forEach(s => { s.troops = 150; });
      enemy.squads.forEach(s => { s.troops = 4000; });
      G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
      G.fog.wei[hkey(player.hq, player.hr)] = G.fog.wei[hkey(enemy.hq, enemy.hr)] = FOG_VISIBLE;
      renderMap();
      Math.random = () => mode === 'failed' ? 0.99 : 0.01;
      return [player.id, enemy.id];
    }, mode);
    await page.locator(".tab[onclick*='mil']").click();
    await page.locator(`.mil-unit-row[onclick*="onUnitLeftClick('${ids[0]}'"]`).click();
    if (mode === 'city') {
      await page.evaluate(ids => {
        const [player, enemy] = ids.map(id => G.units.find(u => u.id === id));
        _pendingBattleConfirms.push({ playerSide: [player], enemySide: [enemy], nodeLabel: '汉中', playerIsAttacker: false });
        _showNextBattleConfirm();
      }, ids);
    } else await page.locator(`#mapRoot [onclick*="onUnitLeftClick('${ids[1]}'"]`).click();
    await page.locator('#battleConfirmModal').waitFor();
    const rr = await page.evaluate(() => G._pendingRetreatResult);
    const retreat = page.locator('#bcBtnRetreat');
    if (mode === 'failed') {
      assert.equal(rr.retreatResult, 'failed');
      assert.match(await page.locator('#bcRetreatHint').innerText(), /退路已断/);
      assert.equal(await retreat.isDisabled(), true);
      await page.evaluate(() => confirmBattle(false));
      assert.equal(await page.locator('#battleConfirmModal').isVisible(), true);
      assert.equal(await page.evaluate(() => !!_currentBattleConfirm), true);
      await page.locator('#bcBtnFight').click();
      await page.locator('#battleModal').waitFor();
      assert.equal(await page.evaluate(() => !!_currentBattleReport && _battleReports.length === 0), true);
    } else {
      assert.equal(rr.canRetreat, true);
      const oldPlayerHex = await page.evaluate(id => { const u = G.units.find(u => u.id === id); return [u.hq, u.hr]; }, ids[0]);
      await retreat.click();
      const enemy = await page.evaluate(id => {
        const u = G.units.find(u => u.id === id);
        return { hex: [u.hq, u.hr], city: getUnitNodeId(u), status: u.status };
      }, ids[1]);
      if (mode === 'city') {
        assert.equal(enemy.city, 'hanzhong');
        assert.equal(enemy.status, 'garrison');
      } else {
        assert.deepEqual(enemy.hex, oldPlayerHex);
        assert.equal(enemy.city, null);
        assert.equal(enemy.status, 'halt');
      }
      assert.equal(await page.evaluate(() => !_currentBattleConfirm && !_battleReports.length), true);
    }
    assert.deepEqual(errors, []);
    console.log('PASS field retreat', mode, rr.retreatResult);
  } finally {
    await browser.close();
  }
}

(async () => { for (const mode of ['failed', 'field', 'city']) await run(mode); })()
  .catch(error => { console.error(error); process.exitCode = 1; });
