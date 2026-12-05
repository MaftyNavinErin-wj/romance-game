'use strict';

const assert = require('node:assert/strict');
const { launchGame, saveSlot, reopenSlot } = require('./visual_common');

const choices = '#genericModal button[onclick^="_onSiegeAftermath"]';

async function state(page) {
  return page.evaluate(() => {
    const city = G.cities.shangyong;
    return { owner: city.fac, gold: G.factions.wei.res.gold, morale: city.morale,
      population: city.pop, reputation: G.reputation.wei, turn: G.turn };
  });
}

async function main() {
  const { browser, page: first } = await launchGame('siege_aftermath_save');
  try {
    let page = first;
    await page.locator('#titleScreen .primary').click();
    await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
    await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
    await saveSlot(page, 1);
    await page.evaluate(() => {
      const city = G.cities.shangyong, unit = G.units.find(u => u.fac === 'wei');
      const target = CITY_MAP[city.id], adjacent = hexNeighbors(target.q, target.r)[0];
      Object.assign(unit, { hq: adjacent.col, hr: adjacent.row, status: 'siege', siegeTarget: city.id });
      city.garrison = 50;
      city.siegeDecay = 1;
      G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
      launchSiegeAttack(unit.id);
    });
    await page.locator('#bcBtnFight').click();
    await page.locator('#battleModal button[onclick="closeBattleModal()"]').click({ timeout: 25000 });
    await page.locator(choices).first().waitFor();
    const initial = await state(page);
    assert.equal(initial.owner, 'wei');
    const labels = await page.locator(choices).allInnerTexts();
    assert.deepEqual(labels.map(t => t.split('\n')[0]), ['安民', '劫掠', '屠城']);
    await saveSlot(page, 2);

    for (const [choice, label, gold, morale, population, reputation] of [
      ['pacify', '安民', 10000, 87, 90000, 0],
      ['loot', '劫掠', 10057, 57, 81000, -3],
      ['massacre', '屠城', 10115, 27, 62999, -10],
    ]) {
      page = await reopenSlot(page, 2);
      assert.deepEqual(await page.locator(choices + ':visible').allInnerTexts(), labels);
      assert.deepEqual(await state(page), initial);
      await page.evaluate(() => fastForwardTurns(2));
      assert.deepEqual(await state(page), initial);
      await page.locator(choices).filter({ hasText: label }).click();
      const settled = await state(page);
      assert.deepEqual(settled, { ...initial, gold, morale, population, reputation: initial.reputation + reputation });
      // A second invocation from a stale button must not settle the same occupation again.
      await page.evaluate(id => _onSiegeAftermath('shangyong', 'wei', id), choice);
      assert.deepEqual(await state(page), settled);
      await saveSlot(page, 3);
      page = await reopenSlot(page, 3);
      assert.equal(await page.locator(choices + ':visible').count(), 0);
      assert.deepEqual(await state(page), settled);
      await page.locator('#btnTurn').click();
      await page.waitForFunction(t => G.turn === t + 1, settled.turn);
      console.log(choice, settled, 'advanced to', settled.turn + 1);
    }
    page = await reopenSlot(page, 2);
    await page.locator(choices).first().waitFor();
    // Load a different slot in the same document, with the conquest popup still visible.
    await page.evaluate(() => showSaveLoadPanel('load'));
    await page.locator('.save-slot[data-slot="1"]').click();
    await page.locator('#spBtnAction').click();
    await page.locator('#saveOverlay').waitFor({ state: 'detached' });
    assert.equal(await page.locator(choices + ':visible').count(), 0);
    assert.equal((await state(page)).owner, 'shu');
    await page.locator('#btnTurn').click();
    await page.waitForFunction(() => G.turn === 2);
    console.log('ordinary pre-siege slot advanced to turn 2');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
