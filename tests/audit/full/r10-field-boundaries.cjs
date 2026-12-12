'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r10-field-boundaries');
  try {
    await setup(page, 'field');
    const result = await page.evaluate(() => {
      const originalRandom = Math.random;
      const originalFastForward = _fastForward;
      function army(fac, names, counts, type = 'heavy', terrain = 'plain') {
        const { col, row } = Object.keys(HEX_TERRAIN).map(hparse).find(p =>
          !HEX_CITY[hkey(p.col, p.row)] && getTerrainAt(p.col, p.row) === terrain);
        return Object.assign(createUnit({
          fac, spawnCityId: fac === 'wei' ? 'liangzhou' : fac === 'wu' ? 'jianye' : 'chengdu',
          squads: names.map((genName, index) => ({
            genName, type, troops: counts[index], maxTroops: counts[index], morale: 80,
          })),
        }), { hq: col, hr: row, status: 'halt', _apRemaining: undefined });
      }

      function field(names, counts, enemyCount, terrain = 'plain', extraName) {
        const fac = names.includes('贺齐') ? 'wu' : 'wei';
        const a = army(fac, names, counts);
        const d = army('shu', ['魏延'], [enemyCount]);
        const attackers = extraName ? [a, army(fac, [extraName], [1000])] : [a];
        G.units = [...attackers, d];
        const before = attackers.reduce((sum, u) => sum + getUnitTroops(u), 0);
        const report = resolveBattle(attackers, [d], terrain);
        return { skills: (report.skillLogs ?? []).map(l => ({ name: l.name, desc: l.desc })),
          countComparison: [
            before - attackers.reduce((sum, u) => sum + getUnitTroops(u), 0),
            report.atkLost, enemyCount - getUnitTroops(d), report.defLost,
          ],
          temporary: attackers.flatMap(u => u.squads.map(sq =>
            [sq._xiaoyi_atk, sq._defBonus].some(value => value !== undefined))) };
      }

      function retreat(fleeType, chaseType, terrain, rolls, tired = false) {
        const flee = army('shu', ['魏延'], [150], fleeType, terrain);
        const chase = army('wei', ['满宠'], [10000], chaseType);
        if (tired) flee._apRemaining = 0;
        return { ap: [calcUnitAP(flee), calcUnitAP(chase)], outcomes: rolls.map(roll => {
          Math.random = () => roll;
          return calcRetreatResult([flee], [chase]);
        }) };
      }

      try {
        Math.random = () => 0.5;
        const skillCases = {
          pangBelow: field(['庞德'], [1000], 2999),
          pangAt: field(['庞德'], [1000], 3000),
          xiezhen: field(['张辽', '乐进', '李典'], [1000, 1000, 1000], 3000),
          xiezhenSolo: field(['李典'], [3000], 3000),
          heqiForest: field(['贺齐'], [3000], 3000, 'forest'),
          heqiPlain: field(['贺齐'], [3000], 3000),
          chengongSolo: field(['陈宫'], [3000], 3000),
          chengongPair: field(['陈宫'], [3000], 3000, 'plain', '满宠'),
        };

        const reserve = army('wei', ['满宠', '陈群'], [101, 202], 'light');
        setRetainers('满宠', 40);
        setRetainers('陈群', 0);
        const lost = applyBattleLoss([reserve], 0.5, () => 1, 0.5, 61);
        const noLoss = applyBattleLoss([reserve], 0, () => 1);
        const losses = { lost, noLoss, left: reserve.squads.map(s => s.troops),
          retainerLoss: 40 - getRetainers('满宠'),
          retainerExpected: Math.floor(20 * (40 / 101) * RETAINER_PROTECT) };
        const opponent = army('shu', ['魏延'], [300], 'heavy');
        const powers = [calcCombatPower(reserve), calcUnitATK(reserve),
          calcCombatPower(reserve, [opponent], 'hill'), calcUnitATK(reserve, [opponent], 'hill'),
          squadCP(reserve.squads[0], 3, 80, 60, 1.12, 'wei'),
          squadATK(reserve.squads[0], 3, 80, 60, 1.12, 'wei')];

        const retreatCases = [
          retreat('cavalry', 'heavy', 'plain', [0.699, 0.7, 0.951]),
          retreat('light', 'heavy', 'plain', [0.399, 0.4, 0.851]),
          retreat('heavy', 'heavy', 'plain', [0.149, 0.15, 0.601]),
          retreat('heavy', 'light', 'plain', [0.049, 0.05, 0.301]),
          retreat('heavy', 'cavalry', 'plain', [0, 0.1]),
          retreat('cavalry', 'heavy', 'mountain', [0.399, 0.4, 0.851]),
          retreat('cavalry', 'heavy', 'plain', [0.399, 0.4, 0.851], true),
        ];
        Math.random = () => 0;
        const forced = army('shu', ['魏延'], [150], 'cavalry');
        const chasers = [army('wei', ['满宠'], [10000])];
        const legal = canRetreat([forced], chasers);
        forced._retreatedThisTurn = true;
        const repeated = calcRetreatResult([forced], chasers);
        const rebel = calcRetreatResult([{ ...forced, fac: 'rebel', _retreatedThisTurn: false }], chasers);

        const { player, enemy } = window.battleAudit;
        const beforeAmbush = _battleReports.length;
        const beforeAnimation = _pendingBattleAnimations.length;
        G.units = [player, enemy];
        _fastForward = true;
        Math.random = () => 0.5;
        enemy.status = 'ambush';
        const { gold, wood } = G.factions[enemy.fac].res;
        Object.assign(G.factions[enemy.fac].res, { gold: 0, wood: 0 });
        const beforeTroops = [getUnitTroops(player), getUnitTroops(enemy)];
        checkAmbushTriggers();
        Object.assign(G.factions[enemy.fac].res, { gold, wood });
        const ambush = _battleReports.at(-1);
        const animation = _pendingBattleAnimations.at(-1);
        return { skillCases, losses, powers, retreatCases, legal, repeated, rebel,
          ambush: { reports: _battleReports.length - beforeAmbush,
            animations: _pendingBattleAnimations.length - beforeAnimation,
            kind: animation?.kind, hit: ambush?.ambushHit,
            troops: [animation?.posSnap[player.id].troops, animation?.posSnap[enemy.id].troops],
            beforeTroops, lost: ambush?.victimLost, after: getUnitTroops(player), status: enemy.status } };
      } finally {
        Math.random = originalRandom;
        _fastForward = originalFastForward;
      }
    });

    for (const [key, name, value] of [
      ['pangBelow', '抬棺', false], ['pangAt', '抬棺', true],
      ['xiezhen', '协阵', true], ['xiezhenSolo', '协阵', false],
      ['heqiForest', '平越', true], ['heqiPlain', '平越', false],
      ['chengongSolo', '犄角', false], ['chengongPair', '犄角', true],
    ]) {
      const { skills, countComparison, temporary } = result.skillCases[key];
      assert.equal(skills.some(s => s.name === name), value, key);
      assert.equal(countComparison[0], countComparison[1], key);
      assert.equal(countComparison[2], countComparison[3], key);
      assert.ok(temporary.every(value => !value), key);
    }
    assert.match(result.skillCases.xiezhen.skills.find(s => s.name === '协阵').desc, /10%/);
    const { retainerExpected, ...losses } = result.losses;
    assert.deepEqual(losses, { lost: 61, noLoss: 0, left: [81, 161], retainerLoss: retainerExpected });
    for (let i = 0; i < result.powers.length; i += 2) {
      assert.ok(result.powers[i] > 0);
      assert.equal(result.powers[i], result.powers[i + 1]);
    }
    const normal = ['full', 'partial', 'failed'];
    const slower = ['partial', 'failed'];
    result.retreatCases.forEach(({ ap, outcomes }, index) => {
      assert.deepEqual(outcomes.map(o => o.retreatResult), index === 4 ? slower : normal,
        `retreat fixture ${index}, base AP ${ap}`);
      assert.deepEqual(outcomes.map(o => o.canRetreat), outcomes.map(o => o.retreatResult !== 'failed'));
    });
    assert.equal(result.legal, true);
    assert.deepEqual(result.repeated, { canRetreat: false, retreatResult: null });
    assert.deepEqual(result.rebel, result.repeated);
    assert.equal(result.ambush.reports, 1);
    assert.equal(result.ambush.animations, 1);
    assert.equal(result.ambush.kind, 'ambush');
    assert.equal(typeof result.ambush.hit, 'boolean');
    assert.deepEqual(result.ambush.troops, result.ambush.beforeTroops);
    assert.equal(result.ambush.beforeTroops[0] - result.ambush.after, result.ambush.lost);
    assert.equal(result.ambush.status, 'halt');
    console.log('PASS field skills and exact distributed losses, seven retreat tables and AI ambush report');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });

