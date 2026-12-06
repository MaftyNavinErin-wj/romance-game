'use strict';
const assert = require('node:assert/strict');
const { launchGame, saveSlot } = require('../../visual_common');

async function start(page, year, faction, capital) {
  await page.locator('#titleScreen .primary').click();
  await page.locator(`[onclick="onScenarioSelect('${year}')"]`).click();
  const card = page.locator(`[onclick="startAs('${faction}','${year}')"]`);
  assert.match(await card.innerText(), new RegExp(`都城：${capital}`));
  await card.click();
  const skip = page.locator('.tut-skip');
  if (await skip.isVisible()) await skip.click();
}

const capitals = page => page.evaluate(() => ({
  scenario: G.scenarioId,
  owner: G.cities.jianning.fac,
  runtime: Object.values(G.cities).filter(city => city.isCapital).map(city => city.id),
  definitions: CITIES_DEF.filter(city => city.isCapital).map(city => city.id),
}));

async function checkNanman(page) {
  const expected = ['xuchang', 'chengdu', 'jianye', 'jianning'];
  assert.deepEqual(await capitals(page), {
    scenario: '214', owner: 'nanman', runtime: expected, definitions: expected,
  });
  await page.locator('[onclick="switchTab(\'city\')"]').click();
  const city = page.locator('.jun-city[onclick="selCity(\'jianning\')"]');
  if (await city.isVisible()) await city.click();
  assert.match(await page.locator('.cd-name').innerText(), /建宁.*★国都/);
  const billetCities = await page.evaluate(() => getBilletCities('nanman'));
  assert.deepEqual(billetCities, ['jianning']);
}

async function main() {
  const { browser, page } = await launchGame('r4-nanman-capital');
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('dialog', dialog => dialog.accept());
  try {
    await start(page, '214', 'nanman', '建宁');
    await checkNanman(page);

    await saveSlot(page, 1);
    await page.evaluate(async () => {
      const { value } = await _store.get(SAVE_KEY_PREFIX + 1);
      const old = JSON.parse(value);
      delete old.cities.jianning.isCapital;
      await _store.set(SAVE_KEY_PREFIX + 2, JSON.stringify(old));
    });

    await page.locator('button[title="返回主菜单"]').click();
    await start(page, '190', 'liuyan', '成都');
    const early = await capitals(page);
    assert.equal(early.scenario, '190');
    assert.equal(early.owner, 'liuyan');
    assert.ok(!early.runtime.includes('jianning'));
    assert.deepEqual(early.runtime, early.definitions);

    await page.evaluate(() => showSaveLoadPanel('load'));
    await page.locator('.save-slot[data-slot="2"]').click();
    await page.locator('#spBtnAction').click();
    await page.locator('#saveOverlay').waitFor({ state: 'detached' });
    await checkNanman(page);

    await page.evaluate(() => {
      const unit = createUnit({
        fac: 'nanman', spawnCityId: 'jianning',
        squads: [{ genName: '孟获', type: 'light', troops: 400, maxTroops: 400, morale: 75 }],
      });
      G.units.push(unit);
      billetUnit(unit.id);
    });
    const billet = page.locator('#genericModal [onclick^="_confirmBillet"]');
    assert.equal(await billet.count(), 1);
    assert.match(await billet.innerText(), /建宁.*★/);
    await billet.click();
    assert.ok(await page.evaluate(() => G.cities.jianning.billetPool.length > 0));
    assert.deepEqual(pageErrors, []);
    console.log('PASS 214 南蛮都城、部曲驻城资格、190 重开与 214 旧档恢复');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
