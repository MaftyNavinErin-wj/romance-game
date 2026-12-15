'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r65-zero-loot', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const cases = await page.evaluate(() => {
      const city = G.cities.yiling;
      const stock = G.factions.shu.res;
      return [500, 100000].map(pop => {
        Object.assign(city, { pop, popQuality: 20, prefect: null, buildings: {}, morale: 60 });
        const production = getCityProd(city).gold;
        const before = stock.gold;
        G._pendingSiegeAftermath = [city.id];
        _showPendingSiegeAftermath();
        const loot = document.querySelector("#genericModalBody button[onclick$=\"'loot')\"]");
        if (!loot) throw Error('Missing loot button');
        loot.click();
        return { production, gold: stock.gold - before, morale: city.morale, pending: G._pendingSiegeAftermath };
      });
    });
    const [zero, positive] = cases;
    assert.equal(zero.production, 0);
    assert.ok(positive.production > 0);
    assert.equal(positive.gold, Math.floor(positive.production * 0.4 * 12));
    assert.equal(zero.gold, 0, 'Loot is calculated from actual city production, including a valid zero');
    assert.deepEqual(cases.map(c => [c.morale, c.pending]), [[40, null], [40, null]]);
    consoleCollector?.assertClean();
    console.log('PASS siege loot uses zero and positive city gold production');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
