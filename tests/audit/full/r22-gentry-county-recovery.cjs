'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r22-gentry-county-recovery', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const state = await page.evaluate(() => {
      const fid = 'shu';
      const city = G.cities.chengdu;
      const low = Object.values(G.cities).find(c => c.fac === fid && c.id !== city.id);
      const foreign = G.cities.xuchang;
      const stage = getStage(fid);
      G.units = [];
      for (const c of [city, low, foreign]) {
        c.prefect = null;
        c.occupied = 0;
        c.pop = 100000;
      }
      city.gentry = 62;
      delete city.counties;
      const template = COUNTY_DATA[city.id];
      low.counties = [{ name: 'unrelated county', type: 'seat', popShare: 1,
        loyalty: 10, _initPop: 400000 }];
      foreign.counties = [{ name: 'unrelated county', type: 'seat', popShare: 1,
        loyalty: 10, _initPop: 100000 }];
      G.cities.legacySeat = { id: 'legacySeat', fac: fid, pop: 26000, occupied: 0, gentry: 50 };
      processGentry();
      const legacyCity = G.cities.legacySeat;
      const fallbackCounty = { name: legacyCity.counties[0].name, type: legacyCity.counties[0].type,
        popShare: legacyCity.counties[0].popShare, initPop: legacyCity.counties[0]._initPop,
        support: legacyCity.gentry };
      const migrated = city.counties.map(c => [c.name, c.popShare, c._initPop]);
      const first = [low.pop, foreign.pop];
      const frozenLoyalty = low.counties[0].loyalty;
      low.counties[0]._initPop = 100000;
      processGentry();
      const second = [low.pop, foreign.pop];
      return { stage, migrated, expected: template.map(c => [c.name, c.popShare, Math.floor(100000 * c.popShare)]),
        first, frozenLoyalty, second, fallbackCounty, citySupport: city.gentry, countySupport: _aggregateGentry(city) };
    });
    assert.deepEqual(state.migrated, state.expected);
    assert.deepEqual(state.first, [100000, 95000]);
    assert.deepEqual(state.second, [95000, 90250]);
    assert.ok(state.frozenLoyalty < 20, state.stage);
    assert.deepEqual(state.fallbackCounty, { name: 'legacySeat', type: 'seat', popShare: 1, initPop: 26000, support: 50 });
    assert.equal(state.citySupport, state.countySupport);
    console.log('PASS old-save counties restore and exhausted households stop hiding');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
