'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r20-battle-ambush-outcomes', async page => {
  const outcomes = await page.evaluate(() => {
    const { field, army, stage, roll } = window.battleFixture;
    return [
      { hit: true, win: true, terrain: 'water', advised: true, victim: '蒋钦' },
      { hit: true, win: false, terrain: 'forest', advised: true, victim: '蒋钦' },
      { hit: false, win: true, terrain: 'plain', advised: false, victim: '甘宁' },
      { hit: false, win: false, terrain: 'plain', advised: false, victim: '甘宁' },
    ].map(({ hit, win, terrain, advised, victim }) => {
      const pos = hexNeighbors(field.col, field.row)[0];
      const ambusher = army(advised ? 'shu' : 'wei', advised ? '张任' : '张辽', win ? 16000 : 900,
        { status: 'ambush', _advisedAmbush: advised || undefined });
      const target = army('wu', victim, win ? 1900 : 16000,
        { status: 'march', pos, movePath: ['xuchang'], siegeTarget: 'xuchang', _siegeTurnCount: 3 });
      const before = [ambusher, target].map(getUnitTroops);
      stage(ambusher, target);
      G.selUnitId = win ? target.id : ambusher.id;
      roll(hit ? 0 : 0.999, 0.999, 0.5);
      const report = resolveAmbush([ambusher], [target], terrain, false);
      const after = [ambusher, target].map(getUnitTroops);
      return { hit, win, terrain, advised, report, before, after,
        state: [ambusher.status, target.status],
        advisedConsumed: !Object.hasOwn(ambusher, '_advisedAmbush'),
        removedSelection: G.selUnitId === null,
        cleanup: [ambusher, target].every(unit => !Object.hasOwn(unit, '_isDefenderThisBattle')),
 };
    });
  });
  for (const state of outcomes) {
    const { hit, win, terrain, advised, report, before, after } = state;
    assert.deepEqual([report.ambushHit, report.ambushWins, report.terrainType], [hit, win, terrain]);
    assert.deepEqual(before.map((troops, index) => troops - after[index]), [report.ambushLost, report.victimLost]);
    assert.equal(report.moralePenalty > 0, hit);
    assert.equal(state.state[0], 'halt');
    assert.equal(state.cleanup, true);
    if (advised) {
      assert.equal(state.advisedConsumed, true);
      assert.ok(report.skillLogs.some(row => row.name === '落凤'));
      assert.ok(report.skillLogs.some(row => row.name === '诱敌深入'));
    }
    if (terrain === 'water') assert.ok(report.ambushChancePct <= 20);
    if (report.annihilated) assert.equal(state.removedSelection, true);
  }
  assert.ok(outcomes.some(state => state.report.annihilated));
  assert.ok(outcomes.slice(2).some(state => state.report.skillLogs === null));
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
