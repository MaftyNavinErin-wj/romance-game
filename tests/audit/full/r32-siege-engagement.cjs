'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r32-siege-engagement', async page => {
  const result = await page.evaluate(() => {
    const { army, stage, roll, field } = window.battleFixture;
    const [first, second] = hexNeighbors(field.col, field.row);
    G.diplo['wei-shu'] = { status: 'enemy', rel: 0 };
    G.diplo['shu-wei'] = { status: 'enemy', rel: 0 };
    _fastForward = true;
    const reset = (...units) => {
      stage(...units);
      _aiBattleProcessedThisTurn.clear();
      _pendingBattleConfirms.length = 0;
    };
    const player = army('wei', '张辽', 16000);
    const enemy = army('shu', '魏延', 100, { pos: first });
    const camp = army('shu', '王平', 2000, { pos: first, status: 'camp' });
    reset(player, enemy, camp);
    const skippedCamp = aiInitiateBattle(player, enemy);
    const skippedQueue = _pendingBattleConfirms.length;
    const targetedCamp = aiInitiateBattle(player, camp);
    const campConf = _pendingBattleConfirms[0];
    const campUnits = campConf?.enemySide.map(u => u.id);

    const emptyArmy = army('wei', '满宠', 0);
    reset(emptyArmy, enemy);
    const noTroops = aiInitiateBattle(emptyArmy, enemy);
    const noAttacker = aiInitiateBattle(null, enemy);
    const noOdds = estimateWinRate([emptyArmy], []);
    const noArmyQueue = _pendingBattleConfirms.length;

    reset(player, enemy);
    const ready = aiInitiateBattle(player, enemy);
    const firstConfirm = _pendingBattleConfirms[0];
    enemy._retreatedThisTurn = true;
    _showNextBattleConfirm();
    const stale = [_battleReports.length, getUnitTroops(enemy), G.units.includes(enemy)];

    reset(player, enemy);
    enemy._retreatedThisTurn = false;
    const fresh = aiInitiateBattle(player, enemy);
    enemy._retreatedThisTurn = false;
    G.selUnitId = enemy.id;
    roll(0.999);
    _showNextBattleConfirm();
    const aftermath = [G.selUnitId, G.units.includes(enemy), getUnitTroops(enemy), _battleReports[0]?.atkWins];

    const ambusher = army('wei', '曹仁', 5000, { status: 'ambush' });
    const victim1 = army('shu', '廖化', 3000, { pos: first });
    const victim2 = army('shu', '陈到', 3000, { pos: second });
    reset(ambusher, victim1, victim2);
    checkAmbushTriggers();
    const ambush = _pendingBattleConfirms.map(conf => ({
      ambush: conf.ambushBattle, attackers: conf.playerSide.map(u => u.id), defenders: conf.enemySide.map(u => u.id),
    }));
    return { skippedCamp, skippedQueue, targetedCamp, campUnits, campId: camp.id, noTroops, noAttacker, noOdds,
      noArmyQueue, ready, target: firstConfirm?.namedBattle?.target.id, enemy: enemy.id, stale, fresh, aftermath,
      ambush, ambusher: ambusher.id, victim: victim1.id };
  });

  assert.deepEqual([result.skippedCamp, result.skippedQueue, result.targetedCamp, result.campUnits],
    [false, 0, true, [result.campId]]);
  assert.deepEqual([result.noTroops, result.noAttacker, result.noOdds, result.noArmyQueue], [false, false, 0.5, 0]);
  assert.deepEqual([result.ready, result.target, result.stale], [true, result.enemy, [0, 100, true]]);
  assert.deepEqual([result.fresh, result.aftermath], [true, [null, false, 0, true]]);
  assert.deepEqual(result.ambush, [{ ambush: true, attackers: [result.ambusher], defenders: [result.victim] }]);
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
