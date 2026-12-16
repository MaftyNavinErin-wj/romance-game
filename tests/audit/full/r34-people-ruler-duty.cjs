'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r34-people-ruler-duty', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = 'shu';
      const ruler = G.generals[fid].find(g => g.role === 'ruler').name;
      delete G.genLoyalty[ruler];
      G.factions[fid].strategist = null;
      setStrategist(fid, ruler);
      const appointed = G.factions[fid].strategist;
      G.turn++;
      setStrategist(fid, null);
      const removed = G.factions[fid].strategist;
      G.turn++;
      delete G.loyaltyAccum;
      const officer = '赵云';
      G.genLoyalty[officer] = 70;
      setStrategist(fid, officer);
      return {
        ruler, appointed, removed, rulerLoyaltyPresent:Object.hasOwn(G.genLoyalty,ruler),
        loyalty:G.genLoyalty[officer], strategist:G.factions[fid].strategist,
      };
    });
    assert.deepEqual(result, {
      ruler:'刘备', appointed:'刘备', removed:null, rulerLoyaltyPresent:false,
      loyalty:75, strategist:'赵云',
    });
    consoleCollector.assertClean();
    console.log('PASS ruler-duty', JSON.stringify(result));
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
