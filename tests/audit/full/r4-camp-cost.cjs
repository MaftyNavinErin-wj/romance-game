'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

async function main() {
  const { browser, page, consoleCollector } = await launchGame('r4-camp-cost', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    await page.locator('#titleScreen .primary').click();
    await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
    await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();

    const { id, gold, wood } = await page.evaluate(() => {
      const faction = G.factions.wei;
      faction._tech.researched.add('mil10');
      _techEffectCache = {};
      const unit = G.units.find(u => u.fac === 'wei');
      const city = getUnitNodeId(unit);
      const { q, r } = CITY_MAP[city];
      const position = hexNeighbors(q, r).find(({ col, row }) =>
        !HEX_CITY[hkey(col, row)] && !isWaterHex(col, row));
      Object.assign(unit, { hq: position.col, hr: position.row, status: 'halt', mobilizingTurns: 0 });
      // Exactly enough to pay the discounted cost, below the listed base price.
      Object.assign(faction.res, { gold: 60, wood: 48 });
      renderAll();
      return { id: unit.id, gold: faction.res.gold, wood: faction.res.wood };
    });
    await page.locator('.tab[onclick="switchTab(\'mil\')"]').click();
    await page.locator(`#rightContent [onclick="onUnitLeftClick('${id}',event)"]`).click();
    const button = page.locator(`button[onclick="setCamp('${id}')"]`);
    const quote = await button.innerText();
    await button.click();
    const actual = await page.evaluate(id => ({
      gold: G.factions.wei.res.gold,
      wood: G.factions.wei.res.wood,
      status: G.units.find(u => u.id === id).status,
      log: G.logs[0].msg,
    }), id);
    console.log({ quote, charged: [gold - actual.gold, wood - actual.wood], ...actual });
    assert.deepEqual([actual.gold, actual.wood, actual.status], [0, 0, 'camp']);
    assert.match(quote, /金60·木48/);
    assert.match(actual.log, /耗金60 木48/);
    consoleCollector.assertClean();
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
