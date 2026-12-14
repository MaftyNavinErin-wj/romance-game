'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r32-siege-retreat', async page => {
  const result = await page.evaluate(() => {
    const { army, stage, roll, field, at } = window.battleFixture;
    const city = G.cities.xuchang;
    const { q, r } = CITY_MAP[city.id];
    const cityHex = { col: q, row: r };
    const approach = hexNeighbors(q, r).find(p =>
      !HEX_CITY[hkey(p.col, p.row)] && getTerrainAt(p.col, p.row) === 'plain');
    const key = p => hkey(p.col, p.row);
    const pos = u => [u.hq, u.hr];
    const nearby = hexNeighbors(approach.col, approach.row);
    const escape = nearby.find(p => key(p) !== key(cityHex) && !HEX_CITY[key(p)]);
    const original = Object.fromEntries([approach, ...nearby].map(p => [key(p), HEX_TERRAIN[key(p)]]));
    const retreat = (hostile, chased, invalidOrigin = false) => {
      // Isolate the final land-to-water route near the city.
      nearby.forEach(p => { HEX_TERRAIN[key(p)] = 'impassable'; });
      HEX_TERRAIN[key(cityHex)] = 'water';
      if (!hostile) HEX_TERRAIN[key(escape)] = 'water';
      HEX_TERRAIN[key(approach)] = invalidOrigin ? 'impassable' : 'plain';
      city.fac = 'wei';
      G.diplo['shu-wei'].status = hostile ? 'enemy' : 'neutral';
      const withdrawing = army('shu', '王平', 5400, { pos: approach, status: 'siege',
        hexPath: [escape], movePath: [city.id], _apRemaining: 0 });
      const chaser = army('wei', '满宠', 2000, { pos: escape });
      stage(withdrawing, ...(chased ? [chaser] : []));
      roll(0.5);
      doRetreat([withdrawing], chased ? [chaser] : [], 'partial');
      return { pos: pos(withdrawing), status: withdrawing.status, chasedTo: pos(chaser),
        troops: getUnitTroops(withdrawing), path: withdrawing.hexPath, retreated: withdrawing._retreatedThisTurn };
    };
    const trapped = retreat(true, false);
    const emergency = retreat(false, false);
    const forbiddenAdvance = retreat(false, true, true);
    const normalAdvance = retreat(false, true);
    Object.assign(HEX_TERRAIN, original);

    const allBlocked = hexNeighbors(field.col, field.row);
    allBlocked.forEach(p => { HEX_TERRAIN[key(p)] = 'impassable'; });
    const ambusher = army('wei', '张辽', 4200, { pos: field, status: 'ambush', hexPath: allBlocked });
    const spent = army('wei', '曹仁', 0, { pos: field, status: 'ambush', hexPath: allBlocked });
    stage(ambusher, spent);
    _doRetreat2Hex(ambusher, []);
    _doRetreat2Hex(spent, []);
    const blocked = [pos(ambusher), ambusher.status, ambusher.hexPath.length];
    hexNeighbors(allBlocked[0].col, allBlocked[0].row).forEach(p => { HEX_TERRAIN[key(p)] = 'impassable'; });
    HEX_TERRAIN[key(allBlocked[0])] = 'plain';
    _doRetreat2Hex(ambusher, []);
    return { trapped, emergency, forbiddenAdvance, normalAdvance, atApproach: at(approach),
      atCity: at(cityHex), atEscape: at(escape), blocked, field: at(field), opened: pos(ambusher),
      atExit: at(allBlocked[0]), spent: [spent.status, spent.hexPath.length], steps: allBlocked.length };
  });

  assert.deepEqual(result.trapped.pos, result.atApproach);
  assert.ok([result.atCity, result.atEscape].some(([col, row]) =>
    result.emergency.pos[0] === col && result.emergency.pos[1] === row));
  assert.equal(result.emergency.troops, 5400);
  assert.deepEqual(result.forbiddenAdvance.chasedTo, result.atEscape);
  assert.deepEqual(result.normalAdvance.chasedTo, result.atApproach);
  for (const state of [result.trapped, result.emergency, result.forbiddenAdvance, result.normalAdvance]) {
    assert.deepEqual([state.status, state.path, state.retreated], ['halt', [], true]);
  }
  assert.ok(result.normalAdvance.troops > 0 && result.normalAdvance.troops < 5400);
  assert.deepEqual(result.blocked, [result.field, 'halt', 0]);
  assert.deepEqual(result.opened, result.atExit);
  assert.deepEqual(result.spent, ['ambush', result.steps]);
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
