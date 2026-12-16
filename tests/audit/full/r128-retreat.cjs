'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r128-retreat', async page => {
  const result = await page.evaluate(async () => {
    const { at, army, stage, roll } = battleFixture;
    const key = pos => hkey(...at(pos));
    const around = pos => hexNeighbors(...at(pos));
    const distance = (a, b) => hexDist(...at(a), ...at(b));
    const position = unit => [unit.hq, unit.hr];
    const plain = pos => !HEX_CITY[key(pos)] && getTerrainAt(...at(pos)) === 'plain';
    const city = G.cities.xuchang;
    const cityHex = { col: CITY_MAP.xuchang.q, row: CITY_MAP.xuchang.r };
    const origin = around(cityHex).find(p => plain(p) && around(p).every(n =>
      !HEX_CITY[key(n)] || distance(n, cityHex) === 0));
    const foeHex = around(origin).find(p => plain(p) && distance(p, cityHex) === 2);
    const openHex = around(origin).find(p => plain(p) && distance(p, foeHex) === 1);
    const terrain = (pos, value) => { HEX_TERRAIN[key(pos)] = value; };
    const closeRing = pos => around(pos).forEach(p => terrain(p, 'impassable'));
    G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
    G.diplo['wei-wu'].status = G.diplo['wu-wei'].status = 'enemy';
    _playBattleCollisionAnim = _playDuelPreludeAnim = async () => {};

    function field(owner, open, startTerrain = 'plain'){
      city.fac = owner;
      closeRing(cityHex);
      closeRing(origin);
      terrain(origin, startTerrain);
      terrain(foeHex, startTerrain);
      terrain(cityHex, 'plain');
      if(open) terrain(openHex, 'plain');
      const defender = army('wei', '张辽', 850, { pos: origin, _apRemaining: 0 });
      const attacker = army('shu', '魏延', 6500, { pos: foeHex, _apRemaining: 0 });
      stage(defender, attacker);
      _currentBattleConfirm = _currentBattleReport = null;
      _pendingBattleConfirms.length = 0;
      _aiBattleProcessedThisTurn.clear();
      roll(0.05);
      return { attacker, defender };
    }

    const blocked = field('shu', false);
    const initiated = aiInitiateBattle(blocked.attacker, blocked.defender);
    const buttonDisabled = document.getElementById('bcBtnRetreat').disabled;
    const blockedChoice = G._pendingRetreatResult?.retreatResult;
    await confirmBattle(true);
    const blockedReport = _battleReports.at(-1);

    const own = field('wei', false);
    aiInitiateBattle(own.attacker, own.defender);
    const ownChoice = G._pendingRetreatResult?.retreatResult;
    await confirmBattle(false);
    const ownPosition = position(own.defender);

    const alternatives = [];
    for(const startTerrain of ['plain', 'water']){
      const { attacker, defender } = field('shu', true, startTerrain);
      doRetreat([defender], [attacker], 'partial');
      alternatives.push(position(defender));
    }

    const ambush = field('shu', false);
    ambush.defender.status = 'ambush';
    _currentBattleConfirm = { playerSide: [ambush.defender], enemySide: [ambush.attacker], nodeLabel: '许昌城外' };
    roll(0.999);
    confirmAmbushAbort();

    // 守方由 AI 控制。即使骰值足以撤退，无路时也要打完本场并保留战后追击。
    const ai = field('shu', false);
    G.playerFac = 'wu';
    _resolveBattleEngagement([ai.attacker], [ai.defender], '许昌城外');
    const aiReport = _battleReports.at(-1);
    G.playerFac = 'wei';

    // 封住刚攻破城池的所有邻格，留一格最高优先级的空敌城及一个可选空地。
    const ring = around(cityHex);
    const approach = ring.find(p => distance(p, origin) > 0);
    const hostileExit = ring.find(p => distance(p, approach) === 2);
    const safeExit = ring.find(p => distance(p, approach) === 1);
    const siege = [];
    for(const exitOpen of [false, true]){
      city.fac = 'wei';
      city.garrison = 450;
      city.siegeDecay = 0.7;
      closeRing(cityHex);
      closeRing(safeExit);
      terrain(cityHex, 'plain');
      terrain(approach, 'plain');
      terrain(hostileExit, 'plain');
      if(exitOpen) terrain(safeExit, 'plain');
      HEX_CITY[key(hostileExit)] = 'luoyang';
      G.cities.luoyang.fac = 'wu';
      const attacker = army('shu', '魏延', 22000, { pos: approach, status: 'siege',
        siegeTarget: city.id, _siegeTurnCount: 4, _apRemaining: 6 });
      const reserve = army('wei', '典韦', 1400, { pos: cityHex, status: 'garrison' });
      G.factions.shu.ethos.military = 0;
      stage(attacker, reserve);
      G.selUnitId = reserve.id;
      // 典韦必过突围概率。阻断时必须进入现有失败分支。
      roll(0.999);
      const report = resolveSiegeBattle([attacker], [], city, city.name);
      siege.push({ won: report.atkWins, breakout: report.breakoutReports[0],
        alive: G.units.includes(reserve), troops: getUnitTroops(reserve),
        exit: position(reserve), selected: G.selUnitId === reserve.id, captor: position(attacker) });
    }
    return { initiated, buttonDisabled, blockedChoice, blockedType: blockedReport?.type,
      ownChoice, ownPosition, alternatives, ambushPosition: position(ambush.defender),
      aiType: aiReport?.type, aiPursued: aiReport?.pursued,
      aiPosition: position(ai.defender), aiPursuer: position(ai.attacker),
      origin: at(origin), openHex: at(openHex), foeHex: at(foeHex),
      cityHex: at(cityHex), safeExit: at(safeExit), siege };
  });

  assert.equal(result.initiated, true);
  assert.equal(result.buttonDisabled, true);
  assert.equal(result.blockedChoice, 'failed');
  assert.equal(result.blockedType, 'battle');
  assert.equal(result.ownChoice, 'full');
  assert.deepEqual(result.ownPosition, result.cityHex);
  assert.deepEqual(result.alternatives, [result.openHex, result.openHex]);
  assert.deepEqual(result.ambushPosition, result.origin);
  assert.equal(result.aiType, 'battle');
  assert.equal(result.aiPursued, true);
  assert.deepEqual(result.aiPosition, result.origin);
  assert.deepEqual(result.aiPursuer, result.foeHex);
  assert.deepEqual(result.siege, [
    { won: true, breakout: { name: '典韦', success: false, lossRate: 100 },
      alive: false, troops: 0, exit: result.cityHex, selected: false, captor: result.cityHex },
    { won: true, breakout: { name: '典韦', success: true, lossRate: 40 },
      alive: true, troops: 840, exit: result.safeExit, selected: true, captor: result.cityHex },
  ]);
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
