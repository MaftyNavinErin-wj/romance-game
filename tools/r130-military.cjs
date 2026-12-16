'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

const run = battleCase('r130-military', async page => {
  // White-box snapshots at the live field resolver's power calculation.
  const field = await page.evaluate(() => {
    const { army, stage, roll } = battleFixture;
    const make = (fac, roster) => army(fac, null, 0, {
      squads: roster.map(([genName, morale]) => ({
        genName, troops: 2500, maxTroops: 2500, type: 'heavy', morale,
      })),
    });
    function fight(attackers, defenders, options) {
      const units = [...attackers, ...defenders];
      const savedATK = calcUnitATK;
      const beforePower = {};
      calcUnitATK = (unit, enemies, terrain) => {
        const power = savedATK(unit, enemies, terrain);
        if (enemies) beforePower[unit.squads[0].genName] = {
          morale: unit.squads.map(sq => sq.morale),
          atkBonus: unit.squads.map(sq => sq._xiaoyi_atk ?? 1),
          defBonus: unit.squads.map(sq => sq._defBonus ?? 1),
          power,
        };
        return power;
      };
      try {
        stage(...units);
        roll(0.5);
        const report = resolveBattle(attackers, defenders, 'plain', options);
        return { beforePower, report, after: units.map(u => u.squads.map(sq => sq.morale)),
          clean: units.every(u => u.squads.every(sq => !('_xiaoyi_atk' in sq) && !('_defBonus' in sq))) };
      } finally {
        calcUnitATK = savedATK;
      }
    }

    const morale = [true, false].map(weiAttacks => {
      const wei = make('wei', [['于禁', 98], ['陈群', 80]]);
      const shu = make('shu', [['张苞', 12], ['马谡', 80]]);
      return weiAttacks ? fight([wei], [shu]) : fight([shu], [wei]);
    });
    const wanglang = [false, true].map(withZhuge => {
      const wang = make('wei', [['王朗', 15]]);
      const enemy = make('shu', [[withZhuge ? '诸葛亮' : '马谡', 80]]);
      return fight([wang], [enemy], { attackMultiplier: 100 });
    });
    const formation = [false, true].map(withSupport => {
      const main = make('wu', [['全琮', 60], ['朱桓', 96]]);
      const support = make('wu', [['吕范', 80]]);
      const enemy = make('wei', [['陈群', 80]]);
      return fight(withSupport ? [main, support] : [main], [enemy]);
    });
    const synergy = [74, 75].map(intimacy => {
      const friends = make('wu', [['全琮', 60], ['朱桓', 96]]);
      const enemy = make('wei', [['陈群', 80]]);
      setIntimacy('全琮', '朱桓', intimacy);
      return fight([friends], [enemy]);
    });
    return { morale, wanglang, formation, synergy };
  });

  const hasSkill = ({ report }, gen, name) =>
    !!report.skillLogs?.some(log => log.gen === gen && log.name === name);
  for (const fight of field.morale) {
    assert.deepEqual(fight.beforePower['于禁'].morale, [95, 80]);
    assert.deepEqual(fight.beforePower['张苞'].morale, [12, 80]);
    assert.ok(hasSkill(fight, '于禁', '治军'));
    assert.ok(hasSkill(fight, '张苞', '喝阵'));
  }
  for (const [index, fight] of field.wanglang.entries()) {
    assert.equal(fight.report.atkWins, true);
    assert.equal(hasSkill(fight, '王朗', '经义'), !!index);
    assert.deepEqual(fight.beforePower['王朗'].morale, [index ? 5 : 15]);
    assert.deepEqual(fight.after[0], [23], 'restore only the temporary amount before the victory reward');
  }
  const [solo, supported] = field.formation;
  assert.equal(hasSkill(solo, '全琮', '合围'), false);
  assert.ok(hasSkill(supported, '全琮', '合围'));
  assert.deepEqual(solo.beforePower['全琮'].atkBonus, [1, 1]);
  assert.deepEqual(supported.beforePower['全琮'].atkBonus, [1.05, 1.05]);
  assert.deepEqual(supported.beforePower['全琮'].defBonus, [1, 1]);
  assert.deepEqual(supported.beforePower['吕范'].atkBonus, [1]);
  assert.ok(supported.clean);
  const [below, threshold] = field.synergy;
  assert.deepEqual(below.beforePower['全琮'].morale, [60, 96]);
  assert.equal(below.report.synergyLogs, null);
  assert.deepEqual(threshold.beforePower['全琮'].morale, [68, 100]);
  assert.equal(threshold.report.synergyLogs.length, 1);
  assert.match(threshold.report.synergyLogs[0], /全琮.*朱桓/);
  assert.equal(below.report.atkATK, Math.round(below.beforePower['全琮'].power));
  assert.equal(threshold.report.atkATK, Math.round(threshold.beforePower['全琮'].power * 1.10));

  // AI-to-AI named field engagements with the real challenger and acceptance decisions.
  const duels = await page.evaluate(() => {
    const { army, stage, roll, field, at } = battleFixture;
    const near = hexNeighbors(...at(field))[0];
    G.diplo['shu-wu'].status = G.diplo['wu-shu'].status = 'enemy';
    _fastForward = true;
    return [0.1, 0.99].map(acceptanceRoll => {
      const a = army('wu', '甘宁', 4000, { morale: 99 });
      const d = army('shu', '魏延', 2500, { pos: near, morale: 11 });
      d.squads.push({ ...d.squads[0], genName: '赵云', morale: 70 });
      stage(a, d);
      _aiBattleProcessedThisTurn.clear();
      const resolve = _resolveBattleEngagement;
      let entering;
      _resolveBattleEngagement = (attackers, defenders, ...args) => {
        entering = [a.squads.map(sq => sq.morale), d.squads.map(sq => sq.morale)];
        return resolve(attackers, defenders, ...args);
      };
      try {
        roll(0, acceptanceRoll, 0.02, 0.99);
        const started = aiInitiateBattle(a, d);
        const report = _battleReports[0];
        return { started, reports: _battleReports.length, type: report?.type,
          duel: report?.activeDuel, entering, defenderWar: GEN_MAP['赵云'].war };
      } finally {
        _resolveBattleEngagement = resolve;
      }
    });
  });
  for (const outcome of duels) {
    assert.deepEqual([outcome.started, outcome.reports, outcome.type], [true, 1, 'battle']);
  }
  const [accepted, declined] = duels;
  assert.deepEqual(
    [accepted.duel.accepted, accepted.duel.atkName, accepted.duel.defName,
      accepted.duel.mode, accepted.duel.outcome],
    [true, '甘宁', '赵云', 'active', 'defWin'],
  );
  assert.deepEqual(accepted.entering, [[77], [29, 88]]);
  assert.deepEqual(declined.duel, {
    accepted: false, challengerName: '甘宁', refuserName: '赵云', refuserWar: declined.defenderWar,
  });
  assert.deepEqual(declined.entering, [[100], [10, 65]]);

  // Direct invocation of the AI-city fallback. The player city panel only exposes its own sortie button.
  const sortie = await page.evaluate(() => {
    const { army, stage, roll, at } = battleFixture;
    const city = G.cities.chengdu;
    const { q: col, r: row } = CITY_MAP[city.id];
    const front = hexNeighbors(col, row).find(p => !HEX_CITY[hkey(...at(p))] &&
      getHexMoveCost(...at(p), 'heavy') < 999 && !isWaterHex(...at(p)));
    const guard = army('shu', '马超', 4200, { pos: { col, row }, status: 'garrison' });
    const enemy = army('wu', '甘宁', 3000, {
      pos: front, status: 'siege', siegeTarget: city.id, morale: 80,
    });
    const squad = enemy.squads[0];
    stage(guard, enemy);
    const resolve = _resolveBattleEngagement;
    let entering, moraleAfterEngagement;
    _resolveBattleEngagement = (...args) => {
      entering = { guard: args[0][0] === guard, besieger: args[1][0] === enemy,
        origin: args[6].get(guard), morale: squad.morale, defensePenalty: squad._siegeDebuff };
      const result = resolve(...args);
      moraleAfterEngagement = squad.morale;
      return result;
    };
    try {
      roll(0.99);
      sortieFromCity(city.id);
      return { entering, moraleAfterEngagement, morale: squad.morale, clean: !('_siegeDebuff' in squad),
        report: _battleReports.map(r => [r.type, r.atkFac, r.defFac, r.node]),
        label: city.name + '（守方出城）' };
    } finally {
      _resolveBattleEngagement = resolve;
    }
  });
  assert.deepEqual(sortie.entering, {
    guard: true, besieger: true, origin: 'chengdu', morale: 75, defensePenalty: true,
  });
  assert.equal(sortie.morale, Math.min(100, sortie.moraleAfterEngagement + 5));
  assert.equal(sortie.clean, true);
  assert.deepEqual(sortie.report, [['battle', 'shu', 'wu', sortie.label]]);
});

module.exports = { run };
