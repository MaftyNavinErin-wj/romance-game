'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r32-combat-boundaries', async page => {
  const state = await page.evaluate(() => {
    const { field, army, stage, roll } = window.battleFixture;
    const adjacent = hexNeighbors(field.col, field.row)[0];
    const prep = (...units) => {
      stage(...units);
      G.intimacy = {};
      G.genRetainers = {};
      roll(0.99, 0.5);
    };

    // The same neutral opponent fixes type, terrain and morale across the two thresholds.
    const coffin = [5999, 6000].map(enemyTroops => {
      const subject = army('wei', '庞德', 1000);
      subject.squads.push({ ...subject.squads[0], genName: '郝昭' });
      const enemy = army('shu', '马谡', enemyTroops, { pos: adjacent });
      prep(subject, enemy);
      const report = resolveBattle([subject], [enemy], 'plain');
      return {
        ATK: report.atkATK, DEF: report.atkDEF,
        logged: report.skillLogs?.some(row => row.name === '抬棺') ?? false,
        clean: subject.squads.every(sq => !Object.hasOwn(sq, '_xiaoyi_atk') && !Object.hasOwn(sq, '_defBonus')),
        lossesMatch: [subject, enemy].map(getUnitTroops).every((remaining, i) =>
          remaining === [2000 - report.atkLost, enemyTroops - report.defLost][i]),
      };
    });

    const fatherAndSon = [false, true].map(together => {
      const father = army('shu', '关羽', 3200, { pos: adjacent });
      father.squads[0]._classChoice = 'warrior';
      const son = { ...father.squads[0], genName: '关平', troops: 1200, maxTroops: 1200 };
      const separate = army('shu', '关平', 1200, { pos: adjacent });
      if (together) father.squads.push(son);
      const allies = together ? [father] : [father, separate];
      const enemy = army('wei', '郝昭', 3000);
      prep(enemy, ...allies);
      const report = resolveBattle([enemy], allies, 'plain');
      return {
        rows: (report.skillLogs ?? []).filter(row => row.name === '孝义').map(row => row.gen),
        clean: !Object.hasOwn(son, '_xiaoyi_atk'),
      };
    });

    // 周瑜 and 太史慈 already supply the best intelligence and war in each squad list.
    // At identical baseline chance the same roll succeeds only with 甘宁 in the army.
    const raid = [false, true].map(ganning => {
      const raider = army('wu', '周瑜', 2400);
      raider.squads[0]._classChoice = 'strategist';
      raider.squads.push({ ...raider.squads[0], genName: '太史慈' });
      if (ganning) raider.squads.push({ ...raider.squads[0], genName: '甘宁' });
      const defender = army('shu', '诸葛亮', 4000, { pos: adjacent, status: 'camp' });
      prep(raider, defender);
      const chance = calcRaidChance([raider], [defender]);
      return { chance, raider, defender };
    });
    const between = (raid[0].chance + raid[1].chance) / 2;
    for (const trial of raid) {
      prep(trial.raider, trial.defender);
      roll(between, 0.99, 0.5);
      const report = resolveCampBattle([trial.raider], [trial.defender], 'raid', '劫营查验', false);
      trial.success = report.raidSuccess;
      trial.reportChance = report.raidChancePct;
    }

    const main = army('wei', '郝昭', 3000, { type: 'cavalry' });
    const defender = army('shu', '马谡', 1600, { pos: adjacent });
    const baseAttack = calcUnitATK(main, [], 'plain');
    const cavalryAttack = calcUnitATK(main, [defender], 'plain');
    const squad = main.squads[0];
    const general = GEN_MAP[squad.genName];
    const war = getEffectiveStat(general.name, 'war');
    const independent = [
      squadATK(squad, 1, general.com, war, 1),
      squadDEF(squad, 1, general.com, war, 1),
    ];
    main.squads = [];
    const empty = [getMainTroopType(main), calcUnitATK(main, [defender], 'plain'), calcUnitDEF(main, 'plain')];

    return { coffin, fatherAndSon, raid: raid.map(({ chance, success, reportChance }) => ({ chance, success, reportChance })),
      empty, independent, baseAttack, cavalryAttack, unknownOpposition: getEnemyComposition([]) };
  });

  assert.deepEqual(state.coffin.map(result => result.logged), [false, true]);
  assert.ok(state.coffin[1].ATK > state.coffin[0].ATK);
  assert.ok(state.coffin[1].DEF > state.coffin[0].DEF);
  assert.ok(state.coffin.every(result => result.clean && result.lossesMatch));
  assert.deepEqual(state.fatherAndSon, [{ rows: [], clean: true }, { rows: ['关平'], clean: true }]);
  assert.deepEqual(state.raid.map(result => result.success), [false, true]);
  assert.ok(Math.abs(state.raid[1].chance - state.raid[0].chance - 0.20) < 1e-10, JSON.stringify(state.raid));
  assert.ok(state.raid.every(result => result.reportChance === Math.round(result.chance * 100)));
  assert.deepEqual(state.empty, ['light', 0, 0]);
  assert.ok(state.independent.every(value => Number.isFinite(value) && value > 0));
  assert.ok(Math.abs(state.baseAttack * 0.95 - state.cavalryAttack) < 1e-10);
  assert.deepEqual(state.unknownOpposition, { cavalry: 0, light: 0, heavy: 0, archer: 0, siege: 0 });

  const combinations = await page.evaluate(() => {
    const { stage } = window.battleFixture;
    stage();
    const city = Object.values(G.cities).find(candidate => candidate.fac === G.playerFac && !candidate.recruitedThisTurn);
    openRecruitModal(city.id);
    rmToggleSub('sub1', true);
    rmEditSlot('main');
    rmPickType('main', 'cavalry');
    rmEditSlot('sub1');
    const result = ['heavy', 'light', 'archer'].map(type => {
      rmPickType('sub1', type);
      return document.getElementById('recruitModal').textContent.match(/混编效果：[^×]+×[0-9.]+/)?.[0];
    });
    closeRecruitModal();
    return result;
  });
  assert.deepEqual(combinations, ['混编效果：冲突 ×0.94', '混编效果：协同 ×1.08', '混编效果：中性 ×1.00']);
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
