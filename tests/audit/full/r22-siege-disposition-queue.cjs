'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r22-siege-disposition-queue', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const state = await page.evaluate(() => {
      const fid = 'shu';
      const cities = [G.cities.chengdu, Object.values(G.cities).find(c => c.fac === fid && c.id !== 'chengdu')];
      for (const city of cities) {
        city.fac = fid;
        city.garrison = 0;
        city.morale = 50;
        city.pop = 50000;
        city.gentry = 50;
        city.counties = [{ name: city.name, popShare: 1, type: 'seat', loyalty: 50 }];
      }
      G.reputation[fid] = 60;
      G.factions[fid].res.gold = 10000;
      G._pendingSiegeAftermath = cities.map(city => city.id);
      const account = () => ({
        queue: G._pendingSiegeAftermath?.slice() ?? null,
        cities: cities.map(c => [c.pop, c.morale, c.gentry, c.counties[0].loyalty]),
        gold: G.factions[fid].res.gold, rep: G.reputation[fid],
      });
      const initial = account();
      _onSiegeAftermath(cities[1].id, fid, 'loot');
      _onSiegeAftermath(cities[0].id, 'wei', 'loot');
      _onSiegeAftermath(cities[0].id, fid, 'unknown');
      const afterRejected = account();
      const expectedGold = Math.floor((getCityProd(cities[0])?.gold || 50) * 0.4 * 12);
      _onSiegeAftermath(cities[0].id, fid, 'loot');
      const first = account();
      _onSiegeAftermath(cities[0].id, fid, 'loot');
      const afterRepeat = account();
      _onSiegeAftermath(cities[1].id, fid, 'pacify');
      const second = account();
      return { secondCity: cities[1].id, initial, afterRejected, first, afterRepeat, second, expectedGold };
    });
    assert.deepEqual(state.initial, state.afterRejected);
    assert.deepEqual(state.first.queue, [state.secondCity]);
    assert.deepEqual(state.first.cities, [[45000, 30, 35, 35], [50000, 50, 50, 50]]);
    assert.equal(state.first.gold, 10000 + state.expectedGold);
    assert.equal(state.first.rep, 57);
    assert.deepEqual(state.first, state.afterRepeat);
    assert.equal(state.second.queue, null);
    assert.deepEqual(state.second.cities, [[45000, 30, 35, 35], [50000, 60, 55, 55]]);
    assert.equal(state.second.gold, state.first.gold);
    assert.equal(state.second.rep, 57);
    console.log('PASS siege aftermath queue settles each city only once');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
