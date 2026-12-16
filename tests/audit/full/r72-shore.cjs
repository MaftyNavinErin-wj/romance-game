'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r72-shore', async page => {
  const cases = await page.evaluate(async () => {
    const { at, army, stage, roll } = battleFixture;
    const distance = (a, b) => hexDist(...at(a), ...at(b));
    const terrain = p => getTerrainAt(...at(p));
    const eligible = p => !HEX_CITY[hkey(...at(p))] && ['plain', 'water'].includes(terrain(p));
    const neighbors = p => hexNeighbors(...at(p)).filter(eligible);
    const map = Object.keys(HEX_TERRAIN).map(hparse).filter(eligible);

    // The wing only contacts the defender's support. It is two or more
    // hexes from the named defender and has no adjacent route to that hex.
    function layoutFor(attackWater, defenseWater) {
      const source = attackWater ? 'water' : 'plain';
      const objective = defenseWater ? 'water' : 'plain';
      for (const attack of map.filter(p => terrain(p) === source)) {
        for (const target of neighbors(attack).filter(p => terrain(p) === objective)) {
          for (const support of neighbors(target).filter(p => terrain(p) !== objective && distance(p, attack))) {
            const wing = neighbors(support).find(p =>
              terrain(p) !== source && distance(p, target) > 1 && distance(p, attack) > 1);
            if (wing && [target, support].every(p => neighbors(p).some(q =>
              terrain(p) === terrain(q) && [attack, target, support, wing].every(v => distance(v, q))))) {
              return { attack, target, support, wing };
            }
          }
        }
      }
      throw Error('No usable coastal formation: ' + JSON.stringify({ attackWater, defenseWater }));
    }

    _playDuelPreludeAnim = _playBattleCollisionAnim = _playNavalBattleAnim = async () => {};
    showNextBattleReport = () => {};
    G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
    const snapshot = u => ({
      pos: [u.hq, u.hr], troops: getUnitTroops(u), present: G.units.includes(u),
      status: u.status, retreated: !!u._retreatedThisTurn, type: u.squads[0].type,
      temporary: !!(u._isNavalBattle || u.squads[0]._navalApt), route: u.hexPath.length,
    });
    const results = [];
    for (const attackWater of [false, true]) for (const defenseWater of [false, true]) {
      const hex = layoutFor(attackWater, defenseWater);
      for (const mode of ['manual', 'fast', 'map']) for (const wingFirst of [false, true]) {
        for (const supportFirst of [false, true]) {
          const lead = army('wei', '张辽', 8500, { pos: hex.attack, _apRemaining: 0 });
          const wing = army('wei', '曹仁', 7200, { pos: hex.wing, _apRemaining: 0 });
          const target = army('shu', '马谡', 7500, { pos: hex.target, type: 'archer', _apRemaining: 0 });
          const support = army('shu', '伊籍', 7000, { pos: hex.support, _apRemaining: 0 });
          const attackers = wingFirst ? [wing, lead] : [lead, wing];
          const defenders = supportFirst ? [support, target] : [target, support];
          const units = [lead, wing, target, support];
          stage(...attackers, ...defenders);
          _aiBattleProcessedThisTurn.clear();
          updateFog(G.playerFac);
          _fastForward = mode === 'fast';
          roll(0.99);
          const before = units.map(snapshot);
          const started = mode === 'map'
            ? issueUnitMove(lead, target.hq, target.hr, null, true, target.id)
            : aiInitiateBattle(lead, target);
          if (!started) throw Error('Contact rejected: ' + JSON.stringify({ mode, attackWater, defenseWater }));
          let title = null;
          if (_fastForward) {
            _showNextBattleConfirm();
          } else {
            if (mode === 'map') await new Promise(resolve => setTimeout(resolve, 140));
            if (!_currentBattleConfirm) throw Error('Contact was not shown');
            title = document.getElementById('bcLocation').textContent;
            await confirmBattle(true);
          }

          const r = _battleReports[0];
          const after = units.map(snapshot);
          const losses = G.logs.flatMap(({ msg }) =>
            [...msg.matchAll(/撤退被追击，损失(\d+)人/g)].map(match => Number(match[1])));
          results.push({
            mode, attackWater, defenseWater, wingFirst, supportFirst, title, before, after, losses,
            count: _battleReports.length, atk: attackers.map(u => u.id), def: defenders.map(u => u.id),
            moves: units.map((u, i) => hexDist(...before[i].pos, u.hq, u.hr)),
            report: r && {
              type: r.type, naval: !!r.isNaval, atkTroops: r.atkTroops, defTroops: r.defTroops,
              wins: r.atkWins, lost: [r.atkLost, r.defLost], direct: !r.fireResult && !r.activeDuel,
              ids: [r._atkUnitIds, r._defUnitIds], pursued: !!r.pursued,
            },
          });
        }
      }
    }
    _fastForward = false;
    return results;
  });

  assert.equal(cases.length, 48);
  const skipped = [];
  for (const { before, after, report, atk, def, title, count, moves, losses, ...config } of cases) {
    const context = JSON.stringify({ ...config, before, after, moves, report, losses });
    assert.equal(count, 1, context);
    assert.deepEqual([report.type, report.naval, report.atkTroops, report.defTroops, report.ids, report.direct],
      ['battle', config.defenseWater, 15700, 14500, [atk, def], true], context);
    if (title) assert.equal(title.includes('水战'), config.defenseWater, context);

    const lost = start => before.slice(start, start + 2).reduce((total, u, i) =>
      total + u.troops - after[start + i].troops, 0);
    const pursuitLoss = losses.reduce((total, loss) => total + loss, 0);
    assert.deepEqual([lost(0), lost(2)], [
      report.lost[0] + (report.wins ? 0 : pursuitLoss),
      report.lost[1] + (report.wins ? pursuitLoss : 0),
    ], context);
    assert.deepEqual(after.map(u => u.type), before.map(u => u.type), context);
    assert.ok(after.every(u => !u.temporary), context);
    const winners = report.wins ? [0, 1] : [2, 3];
    const losers = report.wins ? [2, 3] : [0, 1];
    assert.ok(losers.every(i => after[i].troops === 0 ? !after[i].present :
      after[i].present && after[i].retreated && after[i].status === 'halt' && after[i].route === 0), context);
    assert.ok(winners.every(i => after[i].present && !after[i].retreated), context);
    assert.equal(report.pursued, losses.length > 0, context);
    const occupied = after.filter(u => u.present).map(u => u.pos.join(','));
    assert.equal(new Set(occupied).size, occupied.length, context);
    if (winners.some(i => moves[i] > 1)) skipped.push(context);
    if (!config.attackWater && !config.defenseWater && !config.wingFirst && !config.supportFirst) {
      assert.equal(report.wins, true, context);
      assert.deepEqual(after[0].pos, before[2].pos, context);
    }
  }
  assert.equal(skipped.length, 0, 'Winner skipped a hex during pursuit. First case: ' + skipped[0]);
});
module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
