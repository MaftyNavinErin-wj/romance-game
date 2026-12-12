'use strict';

const assert = require('node:assert/strict');
const { launchGame, saveSlot } = require('../../visual_common');

async function start(page) {
  await page.locator('#titleScreen .primary').click();
  await page.locator('[onclick="onScenarioSelect(\'214\')"]:visible').click();
  await page.locator('[onclick="startAs(\'wei\',\'214\')"]:visible').click();
  if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
}

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r16-debug-teleport-load');
  try {
    await page.goto(page.url() + '#debug');
    await page.reload({ waitUntil: 'domcontentloaded' });
    page.on('dialog', dialog => dialog.accept());
    await start(page);
    await page.waitForFunction(() => _debug.ready);
    await saveSlot(page, 1);
    await page.locator('#_dbg_corner').click();
    await page.locator('[data-sec="un"] .dbg-section-header').click();
    await page.locator('[data-sec="sv"] .dbg-section-header').click();

    const id = await page.evaluate(() => G.units.find(unit => unit.fac === G.playerFac).id);
    const button = page.locator('#_dbg_un_tp');
    const arm = async () => {
      await page.evaluate(id => {
        G.selUnitId = id;
        window.teleportBeforeTransition = G.units.find(unit => unit.id === id);
      }, id);
      await button.click();
      assert.deepEqual(await page.evaluate(() => _debug.teleportMode), { unitId: id });
    };
    const read = () => page.evaluate(id => {
      const unit = G.units.find(u => u.id === id);
      return {
        replaced: unit !== window.teleportBeforeTransition,
        pos: [unit.hq, unit.hr],
        mode: _debug.teleportMode,
        selection: G.selCity,
      };
    }, id);
    const clickDifferentCity = async () => {
      const city = await page.evaluate(id => {
        const unit = G.units.find(u => u.id === id);
        const city = Object.values(CITY_MAP).find(c => G.cities[c.id]?.fac === G.playerFac &&
          (c.q !== unit.hq || c.r !== unit.hr) && c.id !== G.selCity);
        const center = hexToPixel(city.q, city.r);
        _mapScale = 2.5;
        _mapTx = 480 - center.x * _mapScale;
        _mapTy = 370 - center.y * _mapScale;
        renderAll();
        return city.id;
      }, id);
      const old = await read();
      await page.locator(`#citiesLayer [data-city-id="${city}"]`).click();
      const after = await read();
      assert.equal(after.mode, null);
      assert.equal(after.selection, city);
      assert.deepEqual(after.pos, old.pos);
      assert.equal(await button.evaluate(el => el.classList.contains('dbg-active')), false);
    };

    await page.locator('[data-sv="save"][data-n="1"]').click();
    await arm();
    await page.locator('[data-sv="load"][data-n="1"]').click();
    const debugReloaded = await read();
    assert.equal(debugReloaded.replaced, true);
    assert.equal(debugReloaded.mode, null);
    await clickDifferentCity();

    await arm();
    await page.locator('#_dbg_corner').click();
    await page.locator('button[title="返回主菜单"]').click();
    await page.locator('#tsLoadBtn').click();
    await page.locator('.save-slot[data-slot="1"]').click();
    await page.locator('#spBtnAction').click();
    await page.locator('#saveOverlay').waitFor({ state: 'detached' });
    assert.equal((await read()).replaced, true);
    await clickDifferentCity();

    await page.locator('#_dbg_corner').click();
    await arm();
    await page.locator('#_dbg_corner').click();
    await page.locator('button[title="返回主菜单"]').click();
    await start(page);
    assert.equal((await read()).replaced, true);
    await clickDifferentCity();

    assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
    console.log('debug slot, standard slot, and fresh start with the same unit ID');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
