'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r35-mil-retreat-denied-terrain', async page => {
  const state = await page.evaluate(() => {
    const { at, army, field, stage, roll } = window.battleFixture;
    const ring = hexNeighbors(...at(field));
    const [pursuer, exit] = ring;
    const retreat = (breakout, exitTerrain, outcome = 'partial') => {
      ring.forEach((pos, index) => {
        HEX_TERRAIN[hkey(...at(pos))] = ['impassable', 'deep_water', 'coastal_water'][index % 3];
      });
      HEX_TERRAIN[hkey(...at(exit))] = exitTerrain;
      const unit = army('wei', '张辽', 1000, {
        status: 'march', hexPath: [exit], movePath: ['xuchang'],
        _apRemaining: 0, _breakoutRetreat: breakout,
      });
      const enemy = army('shu', '魏延', 4000, { pos: pursuer });
      stage(unit, enemy);
      roll(0.5);
      const pursuitLoss = calcPursuitLoss([unit], [enemy]);
      doRetreat([unit], [enemy], outcome);
      const read = u => [u.hq, u.hr, getUnitTroops(u)];
      return { unit: read(unit), enemy: read(enemy), pursuitLoss, status: unit.status,
        morale: unit.squads[0].morale, retreated: Boolean(unit._retreatedThisTurn),
        pathLength: unit.hexPath.length, movePath: unit.movePath };
    };
    return { field: at(field), pursuer: at(pursuer), exit: at(exit),
      regular: retreat(false, 'deep_water'), breakout: retreat(true, 'deep_water'),
      open: retreat(true, 'plain'), failed: retreat(true, 'plain', 'failed') };
  });

  for (const [name, pos, enemy] of [
    ['regular', state.field, state.pursuer], ['breakout', state.field, state.pursuer],
    ['open', state.exit, state.field],
  ]) {
    const { pursuitLoss, ...actual } = state[name];
    assert.ok(pursuitLoss > 0 && pursuitLoss < 1000, name);
    assert.deepEqual(actual, { unit: [...pos, 1000 - pursuitLoss], enemy: [...enemy, 4000],
      status: 'halt', morale: 72, retreated: true, pathLength: 0, movePath: [] }, name);
  }
  const { pursuitLoss, ...failed } = state.failed;
  assert.deepEqual(failed, { unit: [...state.field, 1000], enemy: [...state.pursuer, 4000],
    status: 'halt', morale: 80, retreated: false, pathLength: 1, movePath: ['xuchang'] });
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
