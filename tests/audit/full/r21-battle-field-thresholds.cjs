'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r21-battle-field-thresholds', async page => {
  const state = await page.evaluate(() => {
    const { army, stage, roll } = window.battleFixture;
    const attacker = army('wei', '张辽', 1500, { morale: 100 });
    attacker.squads.push({ ...attacker.squads[0], genName: '李典' });
    const defender = army('shu', '王朗', 6800, { morale: 15 });
    defender.squads.push({ ...defender.squads[0], genName: '贺齐', troops: 2500, maxTroops: 2500 });
    const hanDang = army('wu', '韩当', 6800);
    const zhuge = army('shu', '诸葛亮', 2200);
    const base = calcUnitATK;
    const wangSeen = [];
    calcUnitATK = (unit, enemies, terrain) => {
      if (unit === defender) wangSeen.push(unit.squads[0].morale);
      return base(unit, enemies, terrain);
    };
    setIntimacy('张辽', '李典', -75);
    delete G.genWinCount;
    stage(attacker, defender, zhuge);
    roll(0.99);
    const first = resolveBattle([attacker, zhuge], [defender], 'forest');
    const morales = wangSeen.splice(0);
    const bonus = [];
    for (const wins of [0, 10, 20]) {
      const enemy = army('wei', '乐进', 1000);
      hanDang.squads[0] = { ...hanDang.squads[0], troops: 6800, morale: 80 };
      G.genWinCount['韩当'] = wins;
      stage(hanDang, enemy);
      roll(0.99);
      const report = resolveBattle([hanDang], [enemy], 'plain');
      bonus.push({ wins: G.genWinCount['韩当'], attack: report.atkATK, defense: report.atkDEF,
        log: report.skillLogs?.find(log => log.name === '从征')?.desc ?? null });
    }
    const clean = [attacker, defender, hanDang, zhuge].every(u =>
      !Object.hasOwn(u, '_isDefenderThisBattle') && u.squads.every(sq =>
        !Object.hasOwn(sq, '_xiaoyi_atk') && !Object.hasOwn(sq, '_defBonus')));
    return { first, morales, bonus, clean };
  });
  assert.ok(state.first.skillLogs.some(log => log.name === '平越'));
  assert.ok(state.first.skillLogs.some(log => log.name === '经义'));
  assert.ok(state.morales.includes(5), JSON.stringify(state.morales));
  assert.deepEqual(state.bonus.map(entry => entry.wins), [1, 11, 21]);
  assert.deepEqual(state.bonus.map(entry => entry.log), [
    null, '百战老将(10胜) ATK/DEF+5.0%', '百战老将(10胜) ATK/DEF+5.0%',
  ]);
  assert.ok(Math.abs(state.bonus[1].attack - state.bonus[0].attack * 1.05) <= 1);
  assert.ok(Math.abs(state.bonus[1].defense - state.bonus[0].defense * 1.05) <= 1);
  assert.equal(state.bonus[2].attack, state.bonus[1].attack);
  assert.equal(state.bonus[2].defense, state.bonus[1].defense);
  assert.equal(state.clean, true);
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
