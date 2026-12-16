'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r33-battle-siege-relief', async page => {
  const state = await page.evaluate(() => {
    const { army, stage } = window.battleFixture;
    const city = G.cities.chengdu;
    city.fac = 'shu';
    city.garrison = 2000;
    const site = { col: CITY_MAP.chengdu.q, row: CITY_MAP.chengdu.r };
    const [approach, siegeSite] = hexNeighbors(site.col, site.row).filter(pos =>
      !HEX_CITY[hkey(pos.col, pos.row)] && !isWaterHex(pos.col, pos.row));
    return ['resident', 'arriving', 'unbesieged'].map(kind => {
      const arrives = kind !== 'resident';
      const siege = army('wei', '夏侯惇', 4000, { pos: siegeSite, status: 'siege', siegeTarget: city.id,
        _siegeTurnCount: 2 });
      const guard = army('shu', '赵云', 2000, arrives
        ? { pos: approach, type: 'light', status: 'march', hexPath: [site], movePath: [] }
        : { pos: site, type: 'light', status: 'garrison' });
      stage(guard, ...(kind === 'unbesieged' ? [] : [siege]));
      city.siegeDecay = 0.4;
      processUnitMovement();
      processSiegeDecay();
      return { decay: city.siegeDecay, arrived: guard._arrivedThisTurn ?? false,
        status: guard.status, siegeTurns: siege._siegeTurnCount };
    });
  });

  assert.deepEqual(state.map(row => row.status), ['garrison', 'garrison', 'garrison']);
  assert.deepEqual(state.map(row => row.arrived), [false, true, true]);
  assert.ok(Math.abs(state[0].decay - (1 - 0.6 * Math.exp(-0.35))) < 1e-10);
  assert.deepEqual(state.slice(1).map(row => row.decay), [0, 0.4]);
  assert.deepEqual(state.map(row => row.siegeTurns), [3, 3, 2]);
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
