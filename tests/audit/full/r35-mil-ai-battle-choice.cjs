'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r35-mil-ai-battle-choice', async page => {
  const result = await page.evaluate(() => {
    const { at, army, field, stage, roll } = window.battleFixture;
    const neighbor = hexNeighbors(...at(field))[0];
    const fieldKey = hkey(...at(field));
    const neighborKey = hkey(...at(neighbor));
    _fastForward = true;
    G.diplo['wu-shu'].status = G.diplo['shu-wu'].status = 'enemy';
    const duel = terrain => {
      HEX_TERRAIN[fieldKey] = HEX_TERRAIN[neighborKey] = terrain;
      const attacker = army('wu', '甘宁', 7000);
      const defender = army('shu', '赵云', 4000, { pos: neighbor, _retreatedThisTurn: true });
      stage(attacker, defender);
      _aiBattleProcessedThisTurn.clear();
      roll(0.01);
      const launched = aiInitiateBattle(attacker);
      const report = _battleReports[0];
      return { launched, reports: _battleReports.length, type: report?.type, naval: Boolean(report?.isNaval),
        duel: report?.activeDuel && { accepted: report.activeDuel.accepted, attacker: report.activeDuel.atkName,
          defender: report.activeDuel.defName }, before: [report?.atkTroops, report?.defTroops],
        after: [getUnitTroops(attacker), getUnitTroops(defender)] };
    };

    const ambush = random => {
      HEX_TERRAIN[fieldKey] = 'forest';
      HEX_TERRAIN[neighborKey] = 'plain';
      const ambusher = army('shu', '诸葛亮', 5000, { status: 'ambush' });
      const victim = army('wei', '夏侯惇', 5000, { pos: neighbor, status: 'march' });
      G.factions.shu.res.gold = G.factions.shu.res.wood = 0;
      stage(ambusher, victim);
      roll(random);
      checkAmbushTriggers();
      const report = _battleReports[0];
      return { reports: _battleReports.length, type: report?.type, hit: report?.ambushHit,
        log: G.logs.find(entry => entry.msg.startsWith('🎯'))?.msg,
        before: _pendingBattleAnimations[0]?.posSnap[victim.id].troops, after: getUnitTroops(victim) };
    };
    return { land: duel('plain'), water: duel('water'), hit: ambush(0.01), miss: ambush(0.99) };
  });

  for (const [name, state] of Object.entries({ land: result.land, water: result.water })) {
    assert.deepEqual([state.launched, state.reports, state.type, state.naval], [true, 1, 'battle', name === 'water']);
    assert.deepEqual(state.before, [7000, 4000]);
    assert.ok(state.after.some((troops, index) => troops < state.before[index]));
  }
  assert.deepEqual(result.land.duel, { accepted: true, attacker: '甘宁', defender: '赵云' });
  assert.ok(!result.water.duel);
  for (const [kind, state] of Object.entries({ hit: result.hit, miss: result.miss })) {
    assert.deepEqual([state.reports, state.type, state.hit], [1, 'ambush', kind === 'hit']);
    assert.match(state.log, kind === 'hit' ? /诸葛亮部.+奇袭得手！/ : /诸葛亮部.+伏兵被识破！/);
    assert.equal(state.before, 5000);
    assert.ok(state.after < state.before);
  }
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
