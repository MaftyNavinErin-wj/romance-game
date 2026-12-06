'use strict';

const assert = require('node:assert/strict');
const { launchGame, saveSlot } = require('../../visual_common');

async function start(page, scenario, faction) {
  await page.locator('#titleScreen .primary').click();
  await page.locator(`[onclick="onScenarioSelect('${scenario}')"]`).click();
  await page.locator(`[onclick="startAs('${faction}','${scenario}')"]`).click();
  if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
}

async function arrangeLastTurn(page, defeat) {
  await page.evaluate(defeat => {
    Math.random = () => 0.9999;
    for (const city of Object.values(G.cities)) {
      if (defeat && city.fac === 'shu') city.fac = 'wei';
      if (!defeat) city.fac = 'shu';
    }
    G.units = G.units.filter(unit => defeat ? unit.fac !== 'shu' : unit.fac === 'shu');
    invalidateCityCache();
    updateFacStats();
  }, defeat);
}

async function run(mode) {
  const { browser, page } = await launchGame('r4-game-end');
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => dialog.accept());
  const overlay = page.locator('#gameEndOverlay');
  try {
    await start(page, '214', 'shu');
    if (mode === 'load') await saveSlot(page, 1);
    await arrangeLastTurn(page, mode === 'defeat');
    await page.locator('#btnTurn').click();
    await page.waitForFunction(() => G.turn === 2 && !document.getElementById('btnTurn').disabled);
    assert.equal(await overlay.count(), 0);
    if (mode === 'restart') {
      await page.locator('button.btn-save-hdr[onclick*="backToTitle()"]').click();
      await start(page, '190', 'caocao');
      assert.deepEqual(await page.evaluate(() => [G.scenarioId, G.playerFac, G.turn]), ['190', 'caocao', 1]);
    } else if (mode === 'load') {
      // Same-page load exercises the save restoration marker without returning to the title.
      assert.equal(await page.evaluate(() => loadFromSlot(1)), true);
      assert.deepEqual(await page.evaluate(() => [G.scenarioId, G.playerFac, G.turn]), ['214', 'shu', 1]);
    }
    if (mode === 'restart' || mode === 'load') {
      await assert.rejects(overlay.waitFor({ state: 'attached', timeout: 1500 }), { name: 'TimeoutError' });
    } else {
      await overlay.waitFor({ state: 'attached' });
      const expected = mode === 'defeat' ? '\u5927\u52bf\u5df2\u53bb' : '\u5929\u4e0b\u4e00\u7edf';
      assert.ok((await overlay.textContent()).includes(expected));
    }
    assert.deepEqual(errors, []);
    console.log('PASS ' + mode);
  } finally {
    await browser.close();
  }
}

async function main() {
  for (const mode of ['victory', 'defeat', 'restart', 'load']) await run(mode);
}

main().catch(error => { console.error(error); process.exitCode = 1; });
