'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r20-battle-retreat-fatigue', async page => {
  const result = await page.evaluate(() => {
    const { field, army, stage, roll } = window.battleFixture;
    const pos = hexNeighbors(field.col, field.row)[0];
    const fleeing = army('wei', '张辽', 600, { type: 'cavalry' });
    const chaser = army('shu', '魏延', 9000, { pos });
    stage(fleeing, chaser);
    roll(0.5);
    const fresh = calcPursuitLoss([fleeing], [chaser]);
    fleeing._apRemaining = 0;
    const fatigued = calcPursuitLoss([fleeing], [chaser]);
    HEX_TERRAIN[hkey(field.col, field.row)] = 'swamp';
    const swamp = calcPursuitLoss([fleeing], [chaser]);
    const empty = army('wei', '张辽', 0);
    const noLoss = calcPursuitLoss([empty], [chaser]);
    fleeing.status = 'march';
    const before = [fleeing.hq, fleeing.hr, getUnitTroops(fleeing)];
    doRetreat([fleeing], [chaser], 'failed');
    const failed = { state: [fleeing.hq, fleeing.hr, getUnitTroops(fleeing)],
      status: fleeing.status, spent: !!fleeing._retreatedThisTurn };
    HEX_TERRAIN[hkey(field.col, field.row)] = 'plain';
    doRetreat([fleeing]);
    const legacy = { state: [fleeing.hq, fleeing.hr, getUnitTroops(fleeing)],
      status: fleeing.status, spent: fleeing._retreatedThisTurn };
    return { fresh, fatigued, swamp, noLoss, before, failed, legacy };
  });
  assert.ok(result.fresh < result.fatigued);
  assert.equal(result.swamp, 24);
  assert.equal(result.noLoss, 0);
  assert.deepEqual(result.failed, { state: result.before, status: 'halt', spent: false });
  assert.notDeepEqual(result.legacy.state.slice(0, 2), result.before.slice(0, 2));
  assert.equal(result.legacy.state[2], result.before[2]);
  assert.equal(result.legacy.status, 'halt');
  assert.equal(result.legacy.spent, true);
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
