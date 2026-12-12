'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r19-rebellion-last-city');
  try {
    const cases = await page.evaluate(() => {
      G.playerFac = 'caocao';
      initGame('190');
      const fid = 'hanfu';
      const { q, r } = CITY_MAP.luoyang;
      const city = G.cities.luoyang;
      const refuge = G.cities.hedong;
      const reported = unit => ({ status: unit.status, fac: unit.fac, node: getUnitNodeId(unit),
        troops: getUnitTroops(unit), move: unit.movePath.slice(), path: unit.hexPath.slice() });

      function revolt(refugeAvailable) {
        for (const other of Object.values(G.cities)) {
          if (other.fac === fid) other.fac = 'liuyan';
        }
        city.fac = fid;
        refuge.fac = refugeAvailable ? fid : 'liuyan';
        const unit = createUnit({ fac: fid, spawnCityId: city.id,
          squads: [{ genName: '闵纯', type: 'archer', troops: 250, maxTroops: 250, morale: 39 }],
        });
        const passing = createUnit({ fac: fid, spawnCityId: city.id,
          squads: [{ genName: '耿武', type: 'light', troops: 500, maxTroops: 500, morale: 80 }],
        });
        Object.assign(passing, { hq: q - 1, hr: r, status: 'march', movePath: [city.id] });
        G.units = [unit, passing];
        const beforePassing = reported(passing);
        _triggerMajorRebellion(city);
        return { owner: city.fac, surviving: G.units.includes(unit), unit: reported(unit),
          beforePassing, afterPassing: reported(passing) };
      }

      const lastCity = revolt(false);
      const withRefuge = revolt(true);
      return { lastCity, withRefuge, refuge: { col: CITY_MAP.hedong.q, row: CITY_MAP.hedong.r } };
    });

    for (const state of [cases.lastCity, cases.withRefuge]) {
      assert.equal(state.owner, 'rebel');
      assert.equal(state.surviving, true);
      assert.equal(state.unit.fac, 'hanfu');
      assert.equal(state.unit.node, 'luoyang');
      assert.equal(state.unit.troops, 250);
      assert.deepEqual(state.afterPassing, state.beforePassing);
    }
    assert.equal(cases.lastCity.unit.status, 'halt');
    assert.deepEqual(cases.lastCity.unit.path, []);
    assert.equal(cases.withRefuge.unit.status, 'march');
    assert.deepEqual(cases.withRefuge.unit.move, ['hedong']);
    assert.deepEqual(cases.withRefuge.unit.path.at(-1), cases.refuge);
    console.log('PASS rebellion releases last-city garrison and preserves valid evacuation routes');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });

