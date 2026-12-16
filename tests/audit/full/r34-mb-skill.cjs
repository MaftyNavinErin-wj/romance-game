'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r34-mb-skill', async page => {
  const result = await page.evaluate(() => {
    const { army, stage, roll } = window.battleFixture;
    const unit = army('wei', '张辽', 1000, { morale: 100 });
    const enemy = army('shu', '刘备', 3000);
    stage(unit, enemy);
    roll(0.5);
    const report = resolveBattle([unit], [enemy], 'plain');
    const cao = army('wei', '曹休', 1000, { type: 'cavalry' });
    const ordinary = army('wei', '夏侯惇', 1000, { type: 'cavalry' });
    return { morale: unit.squads[0].morale, won: report.atkWins, skill: report.skillLogs.some(skill => skill.gen === '张辽' && skill.name === '威风'),
      noContext: applySkills('onCalcAP', {}).flatAP, apBonus: calcUnitAP(cao) - calcUnitAP(ordinary) };
  });
  assert.deepEqual(result, { morale: result.won ? 100 : 78, won: result.won, skill: true, noContext: 0, apBonus: 1 });
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
