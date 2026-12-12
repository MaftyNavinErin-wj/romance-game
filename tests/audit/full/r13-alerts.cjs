'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r13-alerts-across-saves');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const click = handler => page.locator(`[onclick="${handler}"]:visible`).first().click();
  const slot = number => page.locator(`#saveSlotList [data-slot="${number}"]`);
  const overlay = page.locator('#saveOverlay');
  const action = page.locator('#spBtnAction');
  const food = page.locator('#foodAlerts');
  const warning = id => food.locator(`[onclick="confirmFAOnce('${id}')"]`);
  const confirm = async perform => {
    const prompt = page.waitForEvent('dialog').then(async dialog => {
      assert.equal(dialog.type(), 'confirm');
      await dialog.accept();
    });
    await Promise.all([prompt, perform()]);
  };
  const save = async number => {
    await click("showSaveLoadPanel('save')");
    await slot(number).click();
    await action.click();
    await slot(number).locator('.slot-fac').waitFor();
    await page.keyboard.press('Escape');
    await overlay.waitFor({ state: 'detached' });
  };
  const load = async number => {
    await confirm(() => page.locator('[title="返回主菜单"]').click());
    assert.equal(await food.count(), 0);
    await page.locator('#tsLoadBtn').click();
    await slot(number).locator('.slot-fac').waitFor();
    await slot(number).click();
    await confirm(() => action.click());
    await overlay.waitFor({ state: 'detached' });
    await page.locator('#mapRoot').waitFor();
  };
  try {
    page.setDefaultTimeout(5000);
    await start214ShuViaClicks(page);
    const fixture = await page.evaluate(() => {
      const cities = Object.values(G.cities).filter(c => c.fac === 'shu');
      const city = G.cities.chengdu;
      for (const item of cities) { item.storage = 1000000; item.transferCD = 0; }
      city.pop = 550000;
      city.garrison = 1000000;
      city.storage = 0;
      city.buildings.farm = 0;
      city.buildings.granary = 0;
      city.popQuality = 20;
      G.foodAlertCards = [];
      G.resupplyOn = true;
      checkResupply();
      const card = G.foodAlertCards.find(card => card.cityId === city.id);
      return { city: city.id, donor: card?.donor?.id };
    });
    assert.ok(fixture.donor);
    const once = warning(fixture.city);
    await once.waitFor();
    await save(1);
    await food.locator(`[onclick="dismissFA('${fixture.city}')"]`).first().click();
    assert.equal(await once.count(), 0);
    await save(2);

    await load(1);
    assert.equal(await page.evaluate(id => G.foodAlertCards.some(card => card.cityId === id), fixture.city), true);
    await once.waitFor();
    await load(2);
    assert.equal(await page.evaluate(id => G.foodAlertCards.some(card => card.cityId === id), fixture.city), false);
    assert.equal(await once.count(), 0);

    await load(1);
    const before = await page.evaluate(({ donor }) => ({
      storage: G.cities[donor].storage, count: G.transfers.length,
    }), fixture);
    await once.dblclick();
    const after = await page.evaluate(({ donor, city }) => ({
      storage: G.cities[donor].storage, count: G.transfers.length,
      donor: G.transfers.at(-1)?.from, city: G.transfers.at(-1)?.to,
      cd: G.cities[donor].transferCD, alert: G.foodAlertCards.some(card => card.cityId === city),
    }), fixture);
    assert.equal(after.count, before.count + 1);
    assert.ok(after.storage < before.storage);
    assert.equal(after.donor, fixture.donor);
    assert.equal(after.city, fixture.city);
    assert.ok(after.cd > 0);
    assert.equal(after.alert, false);
    assert.equal(await once.count(), 0);
    await load(1);
    await once.waitFor();
    await confirm(() => page.locator('[title="返回主菜单"]').click());
    assert.equal(await food.count(), 0);
    await start214ShuViaClicks(page);
    assert.equal(await page.evaluate(() => G.foodAlertCards.length), 0);
    assert.equal(await once.count(), 0);
    assert.deepEqual(errors, []);
    console.log('PASS two-way save restores and new campaign synchronize food alert UI');
    console.log('PASS double click on a valid restored food alert schedules exactly one delivery');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });


