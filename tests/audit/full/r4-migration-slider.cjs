'use strict';

const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.PR_CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(pathToFileURL(path.resolve(__dirname, '../../../project_romance_v181.html')).href);
    await page.locator('#titleScreen .ts-btn.primary').click();
    await page.locator('#scenarioScreen [onclick="onScenarioSelect(\'214\')"]').click();
    await page.locator('#factionSelectOverlay [onclick="startAs(\'shu\',\'214\')"]').click();
    await page.locator('#mapRoot').waitFor();
    const skip = page.locator('#tut-skip, #tutOverlay .tut-skip');
    if (await skip.isVisible()) await skip.click();

    const openMigration = async cityId => {
      await page.locator(`#rightContent [onclick="selCity('${cityId}')"]`).click();
      await page.locator(`#rightContent [onclick="showMigrateDialog('${cityId}')"]`).click();
    };
    const state = () => page.evaluate(() => ({
      migrationUsed: Boolean(G._migratedThisTurn),
      cities: Object.fromEntries(Object.values(G.cities).map(c => [c.id,
        { pop: c.pop, quality: c.popQuality, morale: c.morale, storage: c.storage }])),
    }));
    const slider = page.locator('#_migSlider');
    const target = page.locator('#_migDst');
    const dialog = slider.locator('../..');
    const initial = await state();
    await openMigration('hanzhong');
    assert.match(await dialog.innerText(), /迁移人口 — 汉中/);
    assert.equal(await slider.inputValue(), '50');
    const bounds = await slider.boundingBox();
    const y = bounds.y + bounds.height / 2;
    await page.mouse.move(bounds.x + bounds.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(bounds.x + bounds.width - 3, y, { steps: 20 });
    assert.equal(await slider.inputValue(), '80', 'one continuing drag must reach the far end');
    assert.match(await dialog.innerText(), /迁移比例：80%/);
    await page.mouse.move(bounds.x + 3, y, { steps: 25 });
    await page.mouse.up();
    assert.equal(await slider.inputValue(), '20');
    assert.match(await dialog.innerText(), /迁移比例：20%/);
    await page.locator('#_migCancel').click();
    assert.equal(await slider.count(), 0);
    assert.deepEqual(await state(), initial);

    await page.keyboard.press('Escape');
    await openMigration('chengdu');
    assert.match(await dialog.innerText(), /迁移人口 — 成都/);
    assert.equal(await slider.inputValue(), '50');
    const firstTarget = await target.inputValue();
    const anotherTarget = await target.locator('option').evaluateAll((options, current) =>
      options.find(option => option.value !== current)?.value, firstTarget);
    assert.ok(anotherTarget, 'Chengdu offers a second eligible destination');
    await target.selectOption(anotherTarget);
    assert.equal(await target.inputValue(), anotherTarget);
    await slider.press('ArrowRight');
    assert.equal(await slider.inputValue(), '55');
    assert.equal(await target.inputValue(), anotherTarget, 'ratio changes preserve the selected destination');
    const plan = await page.evaluate(dst => {
      const src = G.cities.chengdu;
      const { movedPop, arrivedPop } = getMigrationPlan(src, 0.55);
      return { movedPop, arrivedPop, name: G.cities[dst].name, before: fmt(G.cities[dst].pop),
        after: fmt(G.cities[dst].pop + arrivedPop) };
    }, anotherTarget);
    const preview = await dialog.innerText();
    assert.ok(preview.includes('目的城（' + plan.name + '）'));
    assert.ok(preview.includes(plan.before + ' → ' + plan.after));
    assert.deepEqual(await state(), initial, 'draft changes do not change any city');
    await page.locator('#_migOk').click();
    assert.equal(await slider.count(), 0);
    const final = await state();
    assert.equal(final.migrationUsed, true);
    assert.equal(final.cities.chengdu.pop, initial.cities.chengdu.pop - plan.movedPop);
    assert.equal(final.cities[anotherTarget].pop, initial.cities[anotherTarget].pop + plan.arrivedPop);
    assert.deepEqual(Object.keys(final.cities).filter(id => final.cities[id].pop !== initial.cities[id].pop).sort(),
      ['chengdu', anotherTarget].sort());
    assert.equal(await page.locator('#rightContent [onclick^="showMigrateDialog("]').count(), 0,
      'no second migration is available this turn');
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ cancelledSource: '汉中', source: '成都', destination: plan.name,
      moved: plan.movedPop, arrived: plan.arrivedPop }));
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
