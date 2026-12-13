'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r21-ai-billet-overflow');
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = 'wei';
      const fac = G.factions[fid];
      const reserveCities = getBilletCities(fid).map(id => G.cities[id]);
      const city = G.cities.xuchang;
      const busy = createUnit({ fac: fid, spawnCityId: city.id, squads: [
        { genName: '夏侯渊', type: 'light', troops: 800, maxTroops: 800, morale: 75 },
      ] });
      G.units = [busy];
      fac._aiPlan = { targets: [] };
      fac._aiBudget = { military: 1000 };
      fac.res.gold = 1000;
      for (const entry of reserveCities) entry.billetPool = [];
      const cap = getSquadMax(fid);
      const future = G.turn + 1;
      city.billetPool = [
        { id: 'busy', type: 'light', genName: '夏侯渊', troops: 900, maxTroops: 900, level: 15, readyTurn: G.turn },
        { id: 'main', type: 'light', troops: cap - 1000, maxTroops: cap - 1000, level: 12, readyTurn: G.turn },
        { id: 'overflow', type: 'light', troops: 1700, maxTroops: 1700, level: 8, readyTurn: G.turn },
        { id: 'future', type: 'light', troops: 1500, maxTroops: 1500, level: 14, readyTurn: future },
      ];
      const starting = busy.squads[0].troops + city.billetPool.reduce((sum, entry) => sum + entry.troops, 0);
      const read = () => ({
        incoming: G.units.slice(1).map(u => [u.squads[0].genName, getUnitTroops(u), u.squads[0].maxTroops,
          u.level, u.mobilizingTurns, u._apRemaining]),
        pool: city.billetPool.map(entry => [entry.id, entry.troops]),
        stock: fac.res.gold, budget: fac._aiBudget.military, busy: getUnitTroops(busy),
      });
      aiDoRecruit(fid);
      const first = read();
      G.turn = future;
      aiDoRecruit(fid);
      return { cap, starting, first, second: read() };
    });
    const { cap, first, second } = result;
    const conservation = state => state.busy + state.incoming.reduce((total, army) => total + army[1], 0) +
      state.pool.reduce((total, entry) => total + entry[1], 0);
    assert.equal(first.incoming.length, 1);
    assert.notEqual(first.incoming[0][0], '夏侯渊');
    assert.deepEqual(first.incoming[0].slice(1), [cap, cap, Math.round(((cap - 1000) * 12 + 8000) / cap), 2, 0]);
    assert.deepEqual(first.pool, [['busy', 900], ['overflow', 700], ['future', 1500]]);
    assert.equal(second.incoming.length, 2);
    assert.notEqual(second.incoming[1][0], first.incoming[0][0]);
    assert.notEqual(second.incoming[1][0], '夏侯渊');
    assert.deepEqual(second.incoming[1].slice(1), [2200, 2200, 12, 2, 0]);
    assert.deepEqual(second.pool, [['busy', 900]]);
    for (const state of [first, second]) {
      assert.equal(conservation(state), result.starting);
      assert.deepEqual([state.stock, state.budget], [1000, 1000]);
    }
    console.log('PASS generic AI redeployment keeps officer-bound and future entries separate and conserves overflow');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });