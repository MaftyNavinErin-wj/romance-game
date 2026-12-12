'use strict';

const assert = require('node:assert/strict');
const { launchGame, reopenSlot, saveSlot } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

const loot = '#genericModal button[onclick="_onSiegeAftermath(\'shangyong\',\'wei\',\'loot\')"]';
const read = page => page.evaluate(() => {
  const city = G.cities.shangyong;
  return {
    turn: G.turn, owner: city.fac, morale: city.morale, pop: city.pop, gold: G.factions.wei.res.gold,
    pending: G._pendingSiegeAftermath ?? null,
    reports: _battleReports.length + Number(!!_currentBattleReport),
    experience: G.units.filter(u => u.fac === 'wei').map(u => [u.id, u.exp, u.level]),
  };
});

async function run(launch = launchGame) {
  const { browser, page: initial, consoleCollector } = await launch('r14-siege-aftermath-save');
  let page = initial;
  const errors = [];
  try {
    const { playerId } = await setup(page, 'siege');
    await page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${playerId}',"]`).click();
    const { x, y } = await page.evaluate(() => {
      const { q, r } = CITY_MAP.shangyong;
      const { x, y } = hexToPixel(q, r);
      const point = new DOMPoint(x, y).matrixTransform(document.getElementById('mapRoot').getScreenCTM());
      return { x: point.x, y: point.y };
    });
    await page.mouse.click(x, y);
    await page.locator('#siegeArrivalModal').getByRole('button', { name: /直接攻城/ }).click();
    const report = page.locator('#battleModal button[onclick="closeBattleModal()"]');
    await report.waitFor({ timeout: 25000 });
    const beforeClose = await read(page);
    assert.equal(await page.evaluate(() => saveToSlot(2)), false);
    await report.click();
    await page.locator(loot).waitFor();
    const captured = await read(page);
    assert.equal(captured.owner, 'wei');
    assert.equal(captured.reports, 0);
    assert.deepEqual(captured.pending, ['shangyong']);
    const [, oldExp, oldLevel] = beforeClose.experience.find(([id]) => id === playerId);
    const [, newExp, newLevel] = captured.experience.find(([id]) => id === playerId);
    assert.ok(newLevel > oldLevel || (newLevel === oldLevel && newExp > oldExp));
    await saveSlot(page, 1);
    await page.evaluate(async () => {
      const item = await _store.get(SAVE_KEY_PREFIX + 1);
      const oldSlot = JSON.parse(item.value);
      oldSlot._pendingSiegeAftermath = 'shangyong';
      await _store.set(SAVE_KEY_PREFIX + 2, JSON.stringify(oldSlot));
    });

    for (const slot of [1, 2]) {
      page = await reopenSlot(page, slot);
      page.on('pageerror', error => errors.push(error.message));
      assert.deepEqual(await read(page), captured);
      // Advance is intercepted by the pending post-battle choice.
      await page.locator('#btnTurn').press('Enter');
      await page.locator(loot).waitFor();
      assert.deepEqual(await read(page), captured);
      const expected = await page.evaluate(() => {
        const city = G.cities.shangyong;
        const option = SIEGE_AFTERMATH.loot;
        return {
          gold: G.factions.wei.res.gold + Math.floor((getCityProd(city).gold || 50) * option.goldMult * 12),
          morale: Math.max(0, Math.min(100, city.morale + option.moraleMod)),
          pop: Math.max(500, Math.floor(city.pop * option.popMult)),
        };
      });
      const stale = await page.locator(loot).elementHandle();
      await page.locator(loot).click();
      const settled = await read(page);
      assert.deepEqual(settled, { ...captured, ...expected, pending: null });
      assert.ok(settled.gold > captured.gold);
      await stale.evaluate(button => button.click());
      assert.deepEqual(await read(page), settled);
      await saveSlot(page, 3);
      page = await reopenSlot(page, 3);
      assert.deepEqual(await read(page), settled);
      assert.equal(await page.locator(loot).count(), 0);
      console.log('aftermath save slot', slot, JSON.stringify(settled));
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
