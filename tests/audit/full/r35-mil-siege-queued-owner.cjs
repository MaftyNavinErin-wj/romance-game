'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r35-mil-siege-queued-owner', async page => {
  const result = await page.evaluate(() => {
    const { army, stage, roll } = window.battleFixture;
    const city = G.cities.shangyong;
    const { q, r } = CITY_MAP[city.id];
    const approach = hexNeighbors(q, r).find(p => !isWaterHex(p.col, p.row) && !HEX_CITY[hkey(p.col, p.row)]);
    const cityHex = { col: q, row: r };
    _fastForward = true;
    const attempt = changedOwner => {
      city.fac = 'shu';
      city.garrison = 600;
      city.siegeDecay = 0.9;
      const siege = army('wei', '张辽', 10000, { pos: approach, status: 'siege', siegeTarget: city.id, _siegeTurnCount: 2 });
      const oldGuard = army('shu', '魏延', 1000, { pos: cityHex, status: 'garrison' });
      const newGuard = army(changedOwner ? 'wu' : 'shu', changedOwner ? '甘宁' : '赵云', 1200,
        { pos: cityHex, status: 'garrison' });
      stage(siege, oldGuard);
      _pendingBattleConfirms.length = 0;
      _aiBattleProcessedThisTurn.clear();
      const launched = aiInitiateBattle(siege);
      const pending = _pendingBattleConfirms.shift();
      const originallyQueued = pending?.enemySide.map(u => u.id);
      G.units = [siege, newGuard];
      if (changedOwner) city.fac = newGuard.fac;
      const read = () => [city.fac, city.garrison, city.siegeDecay, getUnitTroops(siege), getUnitTroops(newGuard)];
      const before = read();
      roll(0.999);
      autoResolvePendingBattle(pending);
      const report = _battleReports[0];
      return { launched, oldGuardId: oldGuard.id, newGuardId: newGuard.id, siegeId: siege.id, originallyQueued,
        queuedOwner: pending?.siegeDefFac, before, after: read(), reportCount: _battleReports.length,
        report: report && { type: report.type, atkFac: report.atkFac, defFac: report.defFac,
          playerWasAttacker: report.playerWasAttacker, attackers: report._atkUnitIds, defenders: report._defUnitIds } };
    };
    return { changed: attempt(true), unchanged: attempt(false), cityId: city.id };
  });

  for (const state of [result.changed, result.unchanged]) {
    assert.equal(state.launched, true);
    assert.deepEqual(state.originallyQueued, [state.oldGuardId]);
    assert.equal(state.queuedOwner, 'shu');
  }
  assert.equal(result.changed.reportCount, 0);
  assert.deepEqual(result.changed.after, result.changed.before);
  const normal = result.unchanged;
  assert.equal(normal.reportCount, 1);
  assert.deepEqual(normal.report, { type: 'siege', atkFac: 'wei', defFac: 'shu', playerWasAttacker: true,
    attackers: [normal.siegeId], defenders: [normal.newGuardId, `_garrison_${result.cityId}`] });
  assert.equal(normal.after[0], 'wei');
  assert.notDeepEqual(normal.after, normal.before);
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
