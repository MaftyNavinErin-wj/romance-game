'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r20-battle-duel-officers', async page => {
  const result = await page.evaluate(() => {
    const { army, stage, roll } = window.battleFixture;
    const skillMatch = (name, enemy, winRoll, side, skill) => {
      roll(winRoll, 0.5, 0.999);
      const duel = side === 'attack' ? resolveDuel(name, enemy, 'active') : resolveDuel(enemy, name, 'active');
      const atk = army('wei', duel.atkName, 1000), def = army('shu', duel.defName, 1000);
      applyDuelMorale([atk], [def], duel);
      return { name, side, skill, duel, morale: [atk, def].map(unit => unit.squads[0].morale) };
    };
    const skills = [
      skillMatch('典韦', '魏延', 0.999, 'attack', '恶来'), skillMatch('典韦', '魏延', 0, 'defense', '恶来'),
      skillMatch('关兴', '张辽', 0.999, 'attack', '过关'), skillMatch('关兴', '张辽', 0, 'defense', '过关'),
      skillMatch('太史慈', '魏延', 0.999, 'attack', '信义'), skillMatch('太史慈', '魏延', 0, 'defense', '信义'),
    ];
    const guan = army('shu', '关羽', 1800);
    roll(0.999, 0.149);
    const fallback = aiDecideDuelChallenger([guan], 'atk');
    roll(0.999, 0.15);
    const missed = aiDecideDuelChallenger([guan], 'atk', []);
    const attackers = army('wei', '张辽', 2600);
    const wounded = army('shu', '马谡', 2600);
    stage(attackers, wounded);
    setRetainers('马谡', 300);
    G.selUnitId = wounded.id;
    G.genWounded = {};
    roll(0.99, 0.5, 0.30);
    const avoided = resolveDuel('张辽', '马谡', 'passive');
    roll(0.99, 0.5, 0.29);
    const first = resolveDuel('张辽', '马谡', 'passive');
    const medical = { until: G.genWounded['马谡'], inArmy: G.units.includes(wounded),
      wounded: isGenWounded('马谡'), alive: !G.deadGenerals?.has('马谡'), remain: getRetainers('马谡') };
    roll(0.99, 0.5, 0.29);
    const second = resolveDuel('张辽', '马谡', 'passive');
    const post = { inArmy: G.units.includes(wounded), alive: !G.deadGenerals?.has('马谡'),
      selected: G.selUnitId, retainers: getRetainers('马谡'), roster: G.generals.shu.some(g => g.name === '马谡') };
    return { skills, fallback, missed, avoided, first, second, medical, post, turn: G.turn };
  });
  for (const { name, side, skill, duel, morale } of result.skills) {
    assert.deepEqual(duel.duelSkills.map(row => [row.gen, row.name]), [[name, skill]]);
    assert.equal(duel.outcome, side === 'attack' ? 'atkWin' : 'defWin');
    const winner = side === 'attack' ? 0 : 1;
    assert.ok(morale[winner] >= 98);
    assert.equal(morale[1 - winner], name === '太史慈' ? 48 : 58);
  }
  assert.equal(result.fallback, '关羽');
  assert.equal(result.missed, null);
  assert.equal(result.avoided.duelKillResult, null);
  assert.deepEqual(result.first.duelKillResult, { loser: '马谡', result: 'wounded' });
  assert.deepEqual(result.second.duelKillResult, { loser: '马谡', result: 'dead' });
  assert.ok(result.second.defWar < result.first.defWar);
  assert.ok(result.medical.until > result.turn);
  assert.deepEqual({ ...result.medical, until: undefined },
    { until: undefined, inArmy: true, wounded: true, alive: true, remain: 300 });
  assert.deepEqual(result.post, { inArmy: false, alive: false, selected: null, retainers: 0, roster: false });
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
