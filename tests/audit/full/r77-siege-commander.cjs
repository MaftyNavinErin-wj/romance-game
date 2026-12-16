'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

async function fight({ mode, commanders, attackerMorale = [70, 70], defenderMorale = [70, 70],
  defenderSquadTroops = 6000, lejin = false }) {
  G.playerFac = G.selFac = 'wei';
  initGame('214');
  const previousAnimation = _playSiegeBattleAnim;
  const previousATK = calcUnitATK;
  const previousFastForward = _fastForward;
  const previousRandom = Math.random;
  _playSiegeBattleAnim = async () => {};
  _fastForward = mode === 'silent';
  Math.random = () => 0.99;

  try {
    G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
    const city = Object.assign(G.cities.shangyong, { fac: 'shu', garrison: 500, morale: 80, siegeDecay: 0 });
    const { q, r } = CITY_MAP[city.id];
    const front = hexNeighbors(q, r).find(({ col, row }) => !HEX_CITY[hkey(col, row)] &&
      !isWaterHex(col, row) && getHexMoveCost(col, row, 'heavy') < 999);
    if (!front) throw Error('missing land approach');

    const squad = (genName, troops, morale) => ({
      genName, troops, maxTroops: troops, morale, type: 'heavy',
    });
    const attacker = createUnit({ fac: 'wei', spawnCityId: 'xuchang', squads: [
      squad('曹仁', 1600, attackerMorale[0]),
      squad(lejin ? '乐进' : '夏侯渊', 1600, attackerMorale[1]),
    ] });
    const defender = createUnit({ fac: 'shu', spawnCityId: city.id, squads: [
      squad('关羽', defenderSquadTroops, defenderMorale[0]),
      squad('马谡', defenderSquadTroops, defenderMorale[1]),
    ] });
    // createUnit 会自动给 AI 武将选标签，固定用例在编组后设置双方标签。
    attacker.squads[0]._classChoice = commanders[0] ? 'commander' : 'warrior';
    defender.squads[0]._classChoice = commanders[1] ? 'commander' : 'warrior';
    Object.assign(attacker, { hq: front.col, hr: front.row, status: 'halt' });
    G.units = [attacker, defender];
    G.selUnitId = attacker.id;

    const morale = unit => unit.squads.map(sq => sq.morale);
    const combat = {};
    const observeATK = () => {
      calcUnitATK = (unit, enemies, terrain) => {
        if (unit === attacker && enemies?.includes(defender)) combat.attacker ??= morale(unit);
        if (unit === defender && enemies?.includes(attacker)) combat.defender ??= morale(unit);
        return previousATK(unit, enemies, terrain);
      };
    };

    let report;
    if (mode === 'field') {
      observeATK();
      report = resolveBattle([attacker], [defender], 'plain');
    } else {
      Object.assign(attacker, { status: 'siege', siegeTarget: city.id, _siegeTurnCount: 2 });
      if (mode === 'silent') {
        observeATK();
        launchSiegeAttack(attacker.id);
      } else {
        switchTab('mil');
        const assault = document.querySelector(`[onclick="launchSiegeAttack('${attacker.id}')"]`);
        if (!assault) throw Error('missing siege action');
        assault.click();
        const confirm = document.getElementById('bcBtnFight');
        if (document.getElementById('battleConfirmModal').style.display !== 'flex' ||
          !confirm.textContent.includes('发动攻城')) throw Error('missing siege confirmation');
        observeATK();
        confirm.click();
      }
      report = _battleReports[0];
      if (report?.type !== 'siege') throw Error('missing siege report');
    }

    return {
      attackWins: report.atkWins,
      troopCounts: [report.atkTroops, report.defTroops],
      duel: report.activeDuel ?? report.passiveDuel ?? null,
      combat: [combat.attacker, combat.defender],
      settled: [morale(attacker), morale(defender)],
      skills: (report.skillLogs ?? []).filter(log => ['统帅增幅', '先登'].includes(log.name))
        .map(({ gen, desc }) => [gen, desc]),
    };
  } finally {
    calcUnitATK = previousATK;
    _playSiegeBattleAnim = previousAnimation;
    _fastForward = previousFastForward;
    Math.random = previousRandom;
  }
}

// 固定 0.99，无单挑。胜方士气 +11，败方士气 -29。
// 统帅永久 +5，单队士气封顶 100。乐进先登仅在攻城期间临时 +18，结算时扣实际增量。
const cao = ['曹仁', '全军士气+5'];
const guan = ['关羽', '全军士气+5'];
const xiandeng = ['乐进', '攻城士气+18'];
const cases = [
  { name: 'siege without commanders', mode: 'silent', commanders: [false, false],
    combat: [[70, 70], [70, 70]], settled: [[41, 41], [81, 81]], skills: [] },
  { name: 'defending commander', mode: 'report', commanders: [false, true],
    combat: [[70, 70], [75, 75]], settled: [[41, 41], [86, 86]], skills: [guan] },
  { name: 'attack and defense commanders', mode: 'silent', commanders: [true, true],
    combat: [[75, 75], [75, 75]], settled: [[46, 46], [86, 86]], skills: [cao, guan] },
  { name: 'attack and defense caps', mode: 'silent', commanders: [true, true],
    attackerMorale: [98, 91], defenderMorale: [98, 81],
    combat: [[100, 96], [100, 86]], settled: [[71, 67], [100, 97]], skills: [cao, guan] },
  { name: 'Le Jin with commander', mode: 'silent', commanders: [true, false],
    lejin: true, attackerMorale: [80, 70], defenderSquadTroops: 500, attackWins: true,
    combat: [[100, 93], [70, 70]], settled: [[96, 86], [41, 41]], skills: [xiandeng, cao] },
  { name: 'field battle with commanders and Le Jin', mode: 'field', commanders: [true, true],
    lejin: true, attackerMorale: [94, 70],
    combat: [[99, 75], [75, 75]], settled: [[70, 46], [86, 86]], skills: [cao, guan] },
];

async function run(launch = launchGame) {
  const actual = {};
  const expected = {};
  for (const { name, attackWins = false, combat, settled, skills, ...fixture } of cases) {
    const { browser, page, consoleCollector } = await launch('r77-siege-commander');
    try {
      actual[name] = await page.evaluate(fight, fixture);
      const guardTroops = 2 * (fixture.defenderSquadTroops ?? 6000);
      expected[name] = { attackWins, troopCounts: [3200, guardTroops + (fixture.mode === 'field' ? 0 : 500)],
        duel: null, combat, settled, skills };
      console.log(JSON.stringify({ name, ...actual[name] }));
      consoleCollector.assertClean();
    } finally {
      await browser.close();
    }
  }
  assert.deepEqual(actual, expected);
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
