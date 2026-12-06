'use strict';

const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

async function findMarkerPoint(page, cityId, insideItsHex) {
  const marker = page.locator(`#mapSvg .city-g[data-city-id="${cityId}"], #mapSvg .city-g[onclick="handleCityClick('${cityId}')"]`);
  return marker.evaluate((element, { cityId, insideItsHex }) => {
    const box = element.querySelector('circle').getBoundingClientRect();
    const inverse = document.querySelector('#mapRoot').getScreenCTM().inverse();
    for (let x = Math.ceil(box.left); x < box.right; x += 1) {
      for (let y = Math.ceil(box.top); y < box.bottom; y += 1) {
        if (document.elementFromPoint(x, y)?.closest('.city-g') !== element) continue;
        const mapPoint = new DOMPoint(x, y).matrixTransform(inverse);
        const { col, row } = pixelToHex(mapPoint.x, mapPoint.y);
        const hexCity = HEX_CITY[hkey(col, row)] || null;
        if (insideItsHex ? hexCity === cityId : hexCity === null) return { x, y };
      }
    }
    return null;
  }, { cityId, insideItsHex });
}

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
    page.on('dialog', dialog => dialog.accept());
    await page.goto(pathToFileURL(path.resolve(__dirname, '../../../project_romance_v181.html')).href);
    const start = async faction => {
      await page.locator('#titleScreen .ts-btn.primary').click();
      await page.locator('#scenarioScreen [onclick="onScenarioSelect(\'214\')"]').click();
      await page.locator(`#factionSelectOverlay [onclick="startAs('${faction}','214')"]`).click();
      await page.locator('#mapRoot').waitFor();
      const skip = page.locator('#tut-skip, #tutOverlay .tut-skip');
      if (await skip.isVisible()) await skip.click();
    };

    await start('shu');
    const outsideHex = await findMarkerPoint(page, 'chengdu', false);
    assert.ok(outsideHex, 'Chengdu has a visible marker edge over the adjacent empty hex');
    await page.mouse.click(outsideHex.x, outsideHex.y);
    assert.equal(await page.evaluate(() => G.selCity), 'chengdu', 'the visible marker edge selects Chengdu');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => G.selCity), null);
    const insideHex = await findMarkerPoint(page, 'chengdu', true);
    assert.ok(insideHex, 'Chengdu has a visible marker surface inside its own hex');
    await page.mouse.click(insideHex.x, insideHex.y);
    assert.equal(await page.evaluate(() => G.selCity), 'chengdu');

    await page.locator('button[title="返回主菜单"]').click();
    await start('wei');
    const id = await page.evaluate(() => G.units.find(u => u.fac === 'wei' && u.squads[0]?.genName === '曹操').id);
    await page.locator('.tab[onclick="switchTab(\'mil\')"]').click();
    await page.locator(`#rightContent [onclick="onUnitLeftClick('${id}',event)"]`).click();
    const read = () => page.evaluate(id => {
      const unit = G.units.find(u => u.id === id);
      const { q, r } = CITY_MAP.nanyang;
      return {
        selected: G.selUnitId, position: [unit.hq, unit.hr], ap: unit._apRemaining ?? calcUnitAP(unit),
        target: [q, r], movePath: unit.movePath, preview: G._movePreview,
        remaining: unit.hexPath?.length,
      };
    }, id);
    const initial = await read();
    assert.equal(initial.selected, id);
    assert.equal(initial.preview ?? null, null);

    const target = await findMarkerPoint(page, 'nanyang', false);
    assert.ok(target, 'Nanyang has a visible, clickable marker edge');
    await page.mouse.click(target.x, target.y);
    const preview = await read();
    assert.equal(preview.selected, id, 'the first marker click only previews the route');
    assert.deepEqual(preview.position, initial.position);
    assert.deepEqual(preview.movePath, initial.movePath);
    assert.equal(preview.ap, initial.ap);
    assert.deepEqual([preview.preview.destCol, preview.preview.destRow], initial.target);
    assert.equal(preview.preview.label, '南阳');
    assert.deepEqual([preview.preview.cost, preview.preview.turns, preview.preview.hexPath.length], [8.5, 3, 12]);

    await page.mouse.click(target.x, target.y);
    await page.waitForFunction(() => !_marchAnimating);
    const after = await read();
    assert.equal(after.selected, null);
    assert.equal(after.preview ?? null, null);
    assert.deepEqual(after.movePath, ['nanyang']);
    assert.notDeepEqual(after.position, initial.position);
    assert.equal(after.remaining, 8);
    assert.ok(after.ap < initial.ap);
    assert.deepEqual(errors, []);
    console.log('214 成都地图标记边缘／中心选城，许昌→南阳一次预览、二次行军通过');
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
