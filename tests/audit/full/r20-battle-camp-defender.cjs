'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r20-battle-camp-defender', async page => {
  const result = await page.evaluate(() => {
    const { field, army, stage, roll } = window.battleFixture;
    const campPos = hexNeighbors(field.col, field.row)[0];
    return ['raid', 'assault'].map(mode => {
      const attacker = army('wei', '荀彧', 300);
      const defender = army('shu', '魏延', 9000, { pos: campPos, status: 'camp', campMobilizeTurns: 3 });
      stage(attacker, defender);
      G.selUnitId = attacker.id;
      roll(0.01, 0.5);
      const report = resolveCampBattle([attacker], [defender], mode, '守营查验', false);
      return { report, mode, attacker: getUnitTroops(attacker), defender: getUnitTroops(defender),
        exists: G.units.includes(attacker), selection: G.selUnitId,
        camp: [defender.hq, defender.hr, defender.status, defender.campMobilizeTurns],
        cleanup: !Object.hasOwn(defender.squads[0], '_defBonus') && !Object.hasOwn(defender.squads[0], '_fireDebuff'),
        position: [campPos.col, campPos.row] };
    });
  });
  for (const state of result) {
    assert.equal(state.report.atkWins, false);
    assert.equal(state.report.annihilated, true);
    if (state.mode === 'raid') {
      assert.equal(state.report.raidSuccess, true);
      assert.equal(state.report.raidBonus, 1.10);
    }
    assert.deepEqual([state.attacker, state.exists, state.selection], [0, false, null]);
    assert.deepEqual(state.camp, [...state.position, 'camp', 3]);
    assert.equal(state.defender, 9000 - state.report.defLost);
    assert.equal(state.cleanup, true);
  }
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
