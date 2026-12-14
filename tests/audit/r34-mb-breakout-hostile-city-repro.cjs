'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('./r20-battle-fixture.cjs');

const run = battleCase('r34-mb-breakout-hostile-city', async page => {
  const result = await page.evaluate(() => {
    const { army, stage } = window.battleFixture;
    const city = CITY_MAP.xuchang;
    const origin = hexNeighbors(city.q, city.r).find(pos =>
      !HEX_CITY[hkey(pos.col, pos.row)] && getTerrainAt(pos.col, pos.row) === 'plain');
    G.cities.xuchang.fac = 'wei';
    G.diplo['shu-wei'].status = 'enemy';
    G.diplo['wei-shu'].status = 'enemy';
    const unit = army('shu', '刘备', 1000, { pos: origin, _breakoutRetreat: true, _apRemaining: 0 });
    stage(unit);
    for (const pos of hexNeighbors(origin.col, origin.row)) {
      HEX_TERRAIN[hkey(pos.col, pos.row)] = pos.col === city.q && pos.row === city.r ? 'plain' : 'impassable';
    }
    const checks = [];
    for (const breakout of [false, true]) {
      for (const owner of ['wei', 'shu']) {
        G.cities.xuchang.fac = owner;
        Object.assign(unit, { hq: origin.col, hr: origin.row, _breakoutRetreat: breakout });
        doRetreat([unit], [], 'partial');
        checks.push([unit.hq, unit.hr]);
      }
    }
    return { hostile: isHostile('shu', 'wei'), start: [origin.col, origin.row],
      checks, city: [city.q, city.r] };
  });
  assert.equal(result.hostile, true);
  assert.deepEqual(result.checks, [result.start, result.city, result.start, result.city]);
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });

