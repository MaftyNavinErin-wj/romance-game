'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r8-gentry-surrender-garrison');
  try {
    const state = await page.evaluate(() => {
      startAs('caocao', '190');
      const city = G.cities.hefei;
      city.fac = 'sunjian';
      const { q, r } = CITY_MAP.shouchun;
      const makeBesieger = (id, fac) => ({
        id, fac, hq: q, hr: r, status: 'siege', siegeTarget: city.id, _siegeTurnCount: 2,
        squads: [{ genName: null, troops: 1000, maxTroops: 1000, morale: 75, type: 'heavy' }],
        hexPath: [], movePath: [],
      });
      const entrant = makeBesieger('rebel_hefei_test', 'rebel');
      const rival = makeBesieger('third_party_test', 'taoqian');
      G.units = [entrant, rival];
      _triggerGentryBetray(city.id, entrant.fac);

      const unitState = unit => ({ status: unit.status, city: getUnitNodeId(unit),
        target: unit.siegeTarget ?? null, siegeTurns: unit._siegeTurnCount ?? null,
        troops: getUnitTroops(unit) });
      return { owner: city.fac, entrant: unitState(entrant), rival: unitState(rival) };
    });
    assert.deepEqual(state, {
      owner: 'rebel',
      entrant: { status: 'garrison', city: 'hefei', target: null, siegeTurns: null, troops: 1000 },
      rival: { status: 'halt', city: 'shouchun', target: null, siegeTurns: null, troops: 1000 },
    });
    console.log('Gentry surrender: winner enters the surrendered city and rival siege ends in place');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
