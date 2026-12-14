'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r35-mil-march-boundaries', async page => {
  const state = await page.evaluate(() => {
    const { at, army, field, stage } = window.battleFixture;
    const first = hexNeighbors(...at(field))[0];
    const finish = hexNeighbors(...at(first)).find(p =>
      hexDist(...at(field), ...at(p)) === 2 && !HEX_CITY[hkey(...at(p))]);
    for (const pos of [field, first, finish]) {
      HEX_TERRAIN[hkey(...at(pos))] = 'plain';
      delete HEX_ROAD[hkey(...at(pos))];
    }
    const read = unit => ({ pos: [unit.hq, unit.hr], status: unit.status,
      hexPath: unit.hexPath, movePath: unit.movePath, troops: getUnitTroops(unit), ap: unit._apRemaining });
    const unit = army(G.playerFac, '张辽', 1200, {
      status: 'march', hexPath: [first], movePath: ['xuchang'], _apRemaining: 3,
    });
    stage(unit);
    HEX_TERRAIN[hkey(...at(finish))] = 'impassable';
    const initial = read(unit);
    const issued = issueUnitMove(unit, ...at(finish));
    const afterCommand = read(unit);

    const continueMarch = ({ blocked = false, occupied = false, via = false } = {}) => {
      const marcher = army(G.playerFac, '张辽', 1200, {
        status: 'march', hexPath: via ? [first, finish] : [first], movePath: [],
      });
      const friend = army(G.playerFac, '夏侯惇', 800, { pos: first });
      stage(marcher, ...(occupied ? [friend] : []));
      HEX_TERRAIN[hkey(...at(first))] = blocked ? 'impassable' : 'plain';
      HEX_TERRAIN[hkey(...at(finish))] = 'plain';
      const ap = calcUnitAP(marcher);
      processUnitMovement();
      return { ...read(marcher), fullAP: ap, friend: [friend.hq, friend.hr, getUnitTroops(friend)] };
    };
    return { issued, initial, afterCommand, field: at(field), first: at(first), finish: at(finish),
      blocked: continueMarch({ blocked: true }), free: continueMarch(),
      occupiedEnd: continueMarch({ occupied: true }), occupiedThrough: continueMarch({ occupied: true, via: true }) };
  });

  assert.equal(state.issued, false);
  assert.deepEqual(state.afterCommand, state.initial);
  for (const [name, pos, spent] of [
    ['blocked', state.field, 0], ['free', state.first, 1],
    ['occupiedEnd', state.field, 0], ['occupiedThrough', state.finish, 2],
  ]) {
    const actual = state[name];
    assert.deepEqual(actual, { pos, status: 'halt', hexPath: [], movePath: [], troops: 1200,
      ap: actual.fullAP - spent, fullAP: actual.fullAP, friend: [...state.first, 800] }, name);
  }
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
