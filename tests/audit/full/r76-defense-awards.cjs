'use strict';

const assert = require('node:assert/strict');
const {launchGame} = require('../../visual_common');

const cases = [
  {name: 'empty', attackerTroops: 6500, militia: 0, attackWins: true},
  {name: 'militia loses', attackerTroops: 6500, militia: 500, attackWins: true},
  {name: 'militia wins', attackerTroops: 3200, militia: 12500, attackWins: false},
  {name: 'named guard loses', attackerTroops: 6500, militia: 500, guardTroops: 1600, attackWins: true},
  {name: 'named guard wins', attackerTroops: 3200, militia: 500, guardTroops: 12000, attackWins: false},
  {name: 'commander guard wins', attackerTroops: 3200, militia: 500, guardTroops: 12000, commander: true, attackWins: false},
];

async function stage({mode, attackerTroops, militia, guardTroops, commander}) {
  G.playerFac = G.selFac = 'wei';
  initGame('214');
  // Local DOM 验证保留战斗、战报、确认按键及结算，仅跳过动画。
  _playSiegeBattleAnim = async () => {};
  _fastForward = mode === 'silent';
  Math.random = () => 0.99;
  G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
  const city = Object.assign(G.cities.shangyong, {fac: 'shu', garrison: militia, morale: 80, siegeDecay: 0});
  const {q, r} = CITY_MAP[city.id];
  const front = hexNeighbors(q, r).find(({col, row}) => !HEX_CITY[hkey(col, row)] &&
    !isWaterHex(col, row) && getHexMoveCost(col, row, 'heavy') < 999);
  if (!front) throw Error('missing land approach');

  const squad = (genName, troops, type = 'heavy') => ({genName, troops, maxTroops: troops, type, morale: 70});
  const place = (fac, spawnCityId, ...squads) => createUnit({fac, spawnCityId, squads});
  const attacker = Object.assign(place('wei', 'xuchang', squad('张辽', attackerTroops)), {
    status: 'siege', siegeTarget: city.id, hq: front.col, hr: front.row, _siegeTurnCount: 2,
  });
  const homeDefender = place('shu', 'chengdu', squad('赵云', 3000));
  const homeAttacker = place('wei', 'xuchang', squad('曹仁', 3000, 'light'));
  const guard = guardTroops ? place('shu', city.id,
    squad('关羽', guardTroops / 2), squad('马谡', guardTroops / 2)) : null;
  if (guard) guard.squads[0]._classChoice = commander ? 'commander' : 'warrior';
  G.units = [attacker, homeDefender, homeAttacker, ...(guard ? [guard] : [])];
  G.selUnitId = attacker.id;

  function snapshot() {
    return Object.fromEntries([attacker, homeDefender, homeAttacker, ...(guard ? [guard] : [])].flatMap(unit =>
      unit.squads.map(({genName, type, troops, morale}) => [genName, {
        troops, morale, merit: G.genMerit[genName] ?? 0, level: unit.level, unitExp: unit.exp,
        commandExp: G.genStatExp[genName]?.com ?? 0, command: GEN_MAP[genName].com,
        aptitudeExp: G.genAptExp[genName]?.[type] ?? 0, aptitude: GEN_MAP[genName].apt[type],
      }])));
  }

  const before = snapshot();
  if (_fastForward) {
    launchSiegeAttack(attacker.id);
  } else {
    switchTab('mil');
    const assault = document.querySelector(`[onclick="launchSiegeAttack('${attacker.id}')"]`);
    if (!assault) throw Error('missing siege action');
    assault.click();
    const confirm = document.getElementById('bcBtnFight');
    if (document.getElementById('battleConfirmModal').style.display !== 'flex' || !confirm.textContent.includes('发动攻城')) {
      throw Error('missing siege confirmation');
    }
    confirm.click();
  }

  const report = _battleReports[0];
  if (!report) throw Error('missing siege report');
  const outcome = {
    type: report.type, attackWins: report.atkWins, owner: city.fac,
    militiaInArmy: G.units.some(unit => unit.id === '_garrison_' + city.id),
    attackerPresent: G.units.includes(attacker) && getUnitTroops(attacker) > 0,
    guardPresent: !!guard && G.units.includes(guard) && getUnitTroops(guard) > 0,
    attackerIds: report._atkUnitIds, attackerId: attacker.id,
    defenderIds: report._defUnitIds, guardId: guard?.id,
    defenderTroops: report.defTroops, activeDuel: report.activeDuel ?? null,
    commanderLog: report.skillLogs?.filter(row => row.name === '统帅增幅') ?? [],
  };
  const settled = snapshot();

  if (!_fastForward) {
    await new Promise((resolve, reject) => {
      const deadline = Date.now() + 3000;
      function reportIsOpen() {
        if (document.getElementById('battleModal').style.display === 'flex') resolve();
        else if (Date.now() > deadline) reject(Error('siege report did not open'));
        else setTimeout(reportIsOpen, 20);
      }
      reportIsOpen();
    });
  }
  const beforeAward = snapshot();
  const reportButton = document.querySelector('#battleModal button[onclick="closeBattleModal()"]');
  if (_fastForward) showNextBattleReport();
  else reportButton.click();
  const awarded = snapshot();
  if (_fastForward) showNextBattleReport();
  else reportButton.click();
  const replayed = snapshot();
  const reportCleared = !_battleReports.length && !_currentBattleReport;
  const militiaWrites = [G.genMerit[city.name + '守军'], G.genStatExp[city.name + '守军'], G.genAptExp[city.name + '守军']];
  if (!_fastForward && report.atkWins) _onSiegeAftermath(city.id, G.playerFac, 'pacify');
  return {before, settled, beforeAward, awarded, replayed, outcome, reportCleared, militiaWrites};
}

function verify({name, mode, militia, guardTroops, attackWins}, result) {
  const label = `${mode} / ${name}`;
  const {before, settled, beforeAward, awarded, replayed, outcome, reportCleared, militiaWrites} = result;
  const {type, owner, militiaInArmy, attackerIds, attackerId, defenderIds, guardId} = outcome;
  assert.deepEqual([type, outcome.attackWins, owner, outcome.defenderTroops],
    ['siege', attackWins, attackWins ? 'wei' : 'shu', militia + (guardTroops ?? 0)], label);
  assert.deepEqual(attackerIds, [attackerId], label);
  assert.deepEqual(defenderIds, [...(guardId ? [guardId] : []), ...(militia ? ['_garrison_shangyong'] : [])], label);
  assert.equal(militiaInArmy, false, label);
  assert.deepEqual(militiaWrites, [undefined, undefined, undefined], label);
  assert.equal(reportCleared, true, label);
  assert.deepEqual(beforeAward, settled, `show report / ${label}`);
  assert.deepEqual(replayed, awarded, `repeat report / ${label}`);
  for (const genName of ['赵云', '曹仁']) {
    assert.deepEqual(settled[genName], before[genName], `resolve / ${genName} / ${label}`);
    assert.deepEqual(awarded[genName], before[genName], `award / ${genName} / ${label}`);
  }

  const award = (genName, unitExp, merit, commandExp, aptitudeExp) => {
    const from = settled[genName];
    const to = awarded[genName];
    const expSpentOnLevel = (to.level - from.level) * 15;
    assert.deepEqual([to.unitExp - from.unitExp + expSpentOnLevel, to.merit - from.merit,
      Number((to.commandExp - from.commandExp).toFixed(2)), to.aptitudeExp - from.aptitudeExp],
    [unitExp, merit, commandExp, aptitudeExp], `award / ${genName} / ${label}`);
    assert.deepEqual([to.morale, to.command, to.aptitude], [from.morale, from.command, from.aptitude],
      `award / ${genName} / ${label}`);
  };
  assert.equal(settled['张辽'].merit - before['张辽'].merit, attackWins ? 10 : 0, label);
  if (attackWins) {
    assert.equal(outcome.attackerPresent, true, label);
    // 214 魏的开局官职提供部队胜战经验 +15%。
    award('张辽', 17, 8, 2, 3);
  } else if (outcome.attackerPresent) award('张辽', 4, 3, 0.5, 1);
  else award('张辽', 0, 0, 0, 0);

  if (guardTroops) {
    assert.equal(outcome.guardPresent, !attackWins, label);
    for (const genName of ['关羽', '马谡']) {
      if (attackWins) award(genName, 0, 0, 0, 0);
      else award(genName, 11, 8, 2.4, 3);
    }
  }
}

async function run(launch = launchGame) {
  const {browser, page, consoleCollector} = await launch('r76-defense-awards');
  try {
    for (const mode of ['report', 'silent']) {
      for (const fixture of cases) {
        const result = await page.evaluate(stage, {...fixture, mode});
        console.log(JSON.stringify({mode, case: fixture.name, ...result}));
        verify({...fixture, mode}, result);
      }
    }
    consoleCollector.assertClean();
    console.log('PASS r76-defense-awards');
  } finally {
    await browser.close();
  }
}

module.exports = {run};
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
