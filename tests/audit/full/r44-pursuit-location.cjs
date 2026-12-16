'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r44-pursuit-location', async page => {
  const result = await page.evaluate(() => {
    const { army, stage, roll } = window.battleFixture;
    const { q: col, r: row } = CITY_MAP.xuchang;
    const outside = hexNeighbors(col, row).find(p => !HEX_CITY[hkey(p.col, p.row)] &&
      getHexMoveCost(p.col, p.row, 'light') < 999 && !isWaterHex(p.col, p.row));
    function play(mode, advance = true, busy = false) {
      const guard = army('wei', '张辽', 7000, { pos: { col, row }, status: 'garrison',
        movePath: ['xuchang'], _apRemaining: 0 });
      const foe = army('shu', '魏延', 1800, { pos: outside, _apRemaining: 0 });
      stage(guard, foe, ...(busy ? [army('shu', '赵云', 1200, {pos: outside})] : []));
      roll(0.5);
      doRetreat([foe], [guard], mode, { advance });
      return { guard: [guard.hq, guard.hr, guard.status, getUnitNodeId(guard), guard._apRemaining],
        foe: [foe.hq, foe.hr, getUnitTroops(foe)], troops: getUnitTroops(guard) };
    }
    return { home: [col, row], field: [outside.col, outside.row], full: play('full'),
      partial: play('partial'), hold: play('partial', false), busy: play('partial', true, true),
      failed: play('failed') };
  });
  for (const key of ['full', 'partial']) {
    assert.deepEqual(result[key].guard, [...result.field, 'halt', null, 0], key);
    assert.equal(result[key].troops, 7000);
  }
  for (const key of ['hold', 'busy', 'failed'])
    assert.deepEqual(result[key].guard, [...result.home, 'garrison', 'xuchang', 0], key);
  assert.deepEqual(result.partial.foe, result.hold.foe);
  assert.ok(result.partial.foe[2] < 1800);
  assert.equal(result.full.foe[2], 1800);
  assert.deepEqual(result.failed.foe, [...result.field, 1800]);
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
