'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r8-battle-skill-matrix');
  try {
    await setup(page, 'field');
    const { cases, temporary, movement } = await page.evaluate(() => {
      const { player, enemy } = window.battleAudit;
      const originalIntimacy = { ...G.intimacy };
      const originalRetainers = { ...G.genRetainers };
      function army(base, names, { type = 'heavy', status = 'halt', city, troops = 3600 } = {}) {
        const unit = { ...base, status, squads: names.map(genName =>
          ({ ...base.squads[0], genName, type, troops, maxTroops: troops, morale: 80 })) };
        if (city) Object.assign(unit, { hq: CITY_MAP[city].q, hr: CITY_MAP[city].r });
        return unit;
      }
      function settle(atk, def, terrain) {
        G.units = [atk, def];
        G.intimacy = { ...originalIntimacy };
        G.genRetainers = { ...originalRetainers };
        Math.random = () => 0.5;
        return resolveBattle([atk], [def], terrain);
      }
      function compare(test, enabled) {
        const [ids, names, positive, negative, stats] = test;
        const skills = SKILL_REGISTRY.filter(skill => ids.includes(skill.id));
        const conditions = skills.map(skill => skill.condition);
        function report(active) {
          const { options, roster = names, terrain = 'plain', side = 'atk', season = 0, year = 0 } =
            enabled ? positive : negative;
          G.seasonIdx = season;
          G.year = year;
          const subject = army(side === 'atk' ? player : enemy, roster, options);
          const neutral = army(side === 'atk' ? enemy : player, ['马谡']);
          if (!active) skills.forEach(skill => { skill.condition = () => false; });
          try {
            return side === 'atk' ? settle(subject, neutral, terrain) : settle(neutral, subject, terrain);
          } finally {
            skills.forEach((skill, i) => { skill.condition = conditions[i]; });
          }
        }
        const actual = report(true);
        const control = report(false);
        const side = (enabled ? positive : negative).side ?? 'atk';
        return { ids, enabled, stats,
          logs: (actual.skillLogs ?? []).filter(log => skills.some(skill => skill.name === log.name)).map(log => log.desc),
          values: Object.fromEntries(['ATK', 'DEF'].map(stat => [stat, [actual[side + stat], control[side + stat]]])) };
      }

      const matrix = [
        [['jinma'], ['马超'], { options: { type: 'cavalry' } }, {}, { ATK: 15 }],
        [['laodang_atk', 'laodang_def'], ['黄忠'], { year: 13 }, { year: 0 }, { ATK: 10, DEF: 10 }],
        [['yazi'], ['张任', '法正'], { side: 'def' }, {}, { ATK: 15 }],
        [['fangu'], ['魏延'], {}, { side: 'def' }, { ATK: 10 }],
        [['jianshou'], ['曹仁'], { options: { status: 'camp' } }, {}, { DEF: 15 }],
        [['zhonghu'], ['司马懿'], { side: 'def' }, {}, { DEF: 15 }],
        [['xianshou'], ['张任', '王平'], { terrain: 'forest' }, {}, { DEF: 5 }],
        [['huzhu'], ['孙权', '周泰'], {}, { roster: ['孙权'] }, { DEF: 10 }],
        [['xijing'], ['郭淮'], { terrain: 'hill' }, { terrain: 'forest' }, { DEF: 12 }],
        [['huangxu_atk', 'huangxu_def'], ['曹彰'], { options: { type: 'cavalry' } },
          { options: { type: 'cavalry', status: 'siege' } }, { ATK: 5, DEF: 5 }],
        [['duanbing_atk', 'duanbing_def'], ['丁奉'], { season: 3 }, { season: 2 }, { ATK: 10, DEF: 10 }],
        [['zhanyan'], ['马岱'], { options: { type: 'cavalry' } }, {}, { ATK: 5 }],
        [['gangbi_atk', 'gangbi_def'], ['刘封'], {}, { roster: ['刘封', '马谡'] }, { ATK: 8, DEF: 8 }],
        [['huchen_atk', 'huchen_def'], ['程普'], { options: { city: 'jianye' } },
          { options: { city: 'chengdu' } }, { ATK: 10, DEF: 10 }],
      ];
      const cases = matrix.flatMap(test => [compare(test, true), compare(test, false)]);

      function ap(name, type, path) {
        const test = army(player, [name], { type });
        test.hexPath = path;
        return calcUnitAP(test);
      }
      const movement = {
        XiahouYuan: [ap('夏侯渊', 'heavy'), ap('马谡', 'heavy')],
        XuHuang: [ap('徐晃', 'heavy', [1, 2, 3, 4]), ap('徐晃', 'heavy', [1, 2, 3])],
        CaoXiu: [ap('曹休', 'hubao') - ap('马谡', 'hubao'), ap('曹休', 'heavy') - ap('马谡', 'heavy')],
      };

      const atk = army(player, ['庞德'], { troops: 1700 });
      const def = army(enemy, ['马谡'], { troops: 5100 });
      const heldSquad = atk.squads[0];
      const baseAtk = squadATK;
      const baseDef = squadDEF;
      const seen = { ATK: [], DEF: [] };
      squadATK = (sq, ...args) => {
        if (sq === heldSquad) seen.ATK.push(sq._xiaoyi_atk ?? 1);
        return baseAtk(sq, ...args);
      };
      squadDEF = (sq, ...args) => {
        if (sq === heldSquad) seen.DEF.push(sq._defBonus ?? 1);
        return baseDef(sq, ...args);
      };
      const clean = () => !Object.hasOwn(heldSquad, '_xiaoyi_atk') && !Object.hasOwn(heldSquad, '_defBonus') &&
        [atk, def].every(unit => !Object.hasOwn(unit, '_isDefenderThisBattle'));
      const pangdeRows = report => (report.skillLogs ?? []).filter(log => log.name === '抬棺').map(log => log.desc);
      let temporary;
      try {
        const first = settle(atk, def, 'plain');
        const during = { ATK: seen.ATK.splice(0), DEF: seen.DEF.splice(0) };
        const afterFirst = clean();
        // Keep the same squad object but restore troops to exercise just below the threshold.
        atk.squads = [heldSquad];
        heldSquad.troops = 1700;
        def.squads[0].troops = 5099;
        const rematch = settle(atk, def, 'plain');
        temporary = { during, rematch: seen, afterFirst, afterRematch: clean(),
          firstRows: pangdeRows(first), rematchRows: pangdeRows(rematch) };
      } finally {
        squadATK = baseAtk;
        squadDEF = baseDef;
      }
      return { cases, temporary, movement };
    });

    for (const { ids, enabled, stats, logs, values } of cases) {
      const label = `${ids.join('/')} ${enabled ? 'trigger' : 'control'}`;
      assert.deepEqual(logs, enabled ? Object.entries(stats).map(([stat, pct]) => `${stat}+${pct}%`) : [], label);
      for (const [stat, [actual, control]] of Object.entries(values)) {
        const pct = enabled ? stats[stat] ?? 0 : 0;
        if (pct === 0) assert.equal(actual, control, `${label} ${stat}`);
        else assert.ok(Math.abs(actual - control * (1 + pct / 100)) <= 1,
          `${label} ${stat}: got ${actual}, base ${control}, expected +${pct}%`);
      }
    }
    assert.deepEqual(movement, { XiahouYuan: [4, 2], XuHuang: [3, 2], CaoXiu: [1, 0] });
    assert.deepEqual(temporary.firstRows, ['决死一战，ATK/DEF+20%']);
    assert.deepEqual(temporary.rematchRows, []);
    for (const stat of ['ATK', 'DEF']) {
      assert.ok(temporary.during[stat].length > 0 && temporary.during[stat].every(mult => mult === 1.2));
      assert.ok(temporary.rematch[stat].length > 0 && temporary.rematch[stat].every(mult => mult === 1));
    }
    assert.equal(temporary.afterFirst, true);
    assert.equal(temporary.afterRematch, true);
    assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
    console.log(`${cases.length} skill settlement cases, AP and temporary combat bonus cleanup passed`);
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
