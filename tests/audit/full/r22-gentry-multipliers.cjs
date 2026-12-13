'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r22-gentry-multipliers', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const state = await page.evaluate(() => {
      const city = G.cities.chengdu;
      const read = id => [getGentryGoldMult(G.cities[id] || { gentry: 50 }),
        getGentryRecruitMult(id), getGentryMoraleMod(id), getGentryDefMult(id)];
      city.gentry = 60;
      delete city.counties;
      const legacy = read(city.id);
      const missing = read('absent');
      const missingPreview = describeCityGentryChange(null, 10);
      city.counties = [{ loyalty: 80, popShare: 0.25, magnate: true },
        { loyalty: 20, popShare: 0.75, magnate: false }];
      const weighted = read(city.id);
      city.counties.forEach(c => { c.popShare = 0; });
      const noPopulation = read(city.id);
      const hookKey = 'shu-wei';
      delete city.counties;
      G._claimGentryHook = {};
      const beforeInvalid = city.gentry;
      applyGentryOnCapture('absent', 'shu', 'wei');
      const afterInvalid = city.gentry;
      applyGentryOnCapture(city.id, 'shu', 'wei');
      const fallback = city.gentry;
      G._claimGentryHook[hookKey] = 15;
      applyGentryOnCapture(city.id, 'shu', 'wei');
      return { legacy, missing, missingPreview, weighted, noPopulation, beforeInvalid, afterInvalid,
        fallback, hooked: city.gentry };
    });
    assert.deepEqual(state.legacy, [1.05, 0.95, 2, 1]);
    assert.deepEqual(state.missing, [1, 1, 0, 1]);
    assert.equal(state.missingPreview, '豪族+0');
    const expected = [1.10625, 1.0041666666666667, -2.5, 0.8375];
    state.weighted.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) < 1e-9));
    assert.deepEqual(state.noPopulation, state.missing);
    assert.equal(state.afterInvalid, state.beforeInvalid);
    assert.deepEqual([state.fallback, state.hooked], [30, 45]);
    console.log('PASS weighted county effects and legacy capture support');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
