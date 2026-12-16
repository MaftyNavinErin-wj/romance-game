'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r20-battle-ambush-outcomes', async page => {
  const outcomes = await page.evaluate(() => {
    const { field, army, stage, roll } = window.battleFixture;
    return [
      { hit: true, win: true, terrain: 'water', advised: true, victim: '蒋钦' },
      { hit: true, win: false, terrain: 'forest', advised: true, victim: '蒋钦' },
      { hit: false, win: true, terrain: 'plain', advised: false, victim: '甘宁' },
      { hit: false, win: false, terrain: 'plain', advised: false, victim: '甘宁' },
    ].map(({ hit, win, terrain, advised, victim }) => {
      const pos = hexNeighbors(field.col, field.row)[0];
      const ambusher = army(advised ? 'shu' : 'wei', advised ? '张任' : '张辽', win ? 16000 : 900,
        { status: 'ambush', _advisedAmbush: advised || undefined });
      const target = army('wu', victim, win ? 1900 : 16000,
        { status: 'march', pos, movePath: ['xuchang'], siegeTarget: 'xuchang', _siegeTurnCount: 3 });
      const before = [ambusher, target].map(getUnitTroops);
      stage(ambusher, target);
      G.selUnitId = win ? target.id : ambusher.id;
      roll(hit ? 0 : 0.999, 0.999, 0.5);
      const report = resolveAmbush([ambusher], [target], terrain, false);
      const after = [ambusher, target].map(getUnitTroops);
      return { hit, win, terrain, advised, report, before, after,
        state: [ambusher.status, target.status],
        advisedConsumed: !Object.hasOwn(ambusher, '_advisedAmbush'),
        removedSelection: G.selUnitId === null,
        cleanup: [ambusher, target].every(unit => !Object.hasOwn(unit, '_isDefenderThisBattle')),
 };
    });
  });
  for (const state of outcomes) {
    const { hit, win, terrain, advised, report, before, after } = state;
    assert.deepEqual([report.ambushHit, report.ambushWins, report.terrainType], [hit, win, terrain]);
    assert.deepEqual(before.map((troops, index) => troops - after[index]), [report.ambushLost, report.victimLost]);
    assert.equal(report.moralePenalty > 0, hit);
    assert.equal(state.state[0], 'halt');
    assert.equal(state.cleanup, true);
    if (advised) {
      assert.equal(state.advisedConsumed, true);
      assert.ok(report.skillLogs.some(row => row.name === '落凤'));
      assert.ok(report.skillLogs.some(row => row.name === '诱敌深入'));
    }
    if (terrain === 'water') assert.ok(report.ambushChancePct <= 20);
    if (report.annihilated) assert.equal(state.removedSelection, true);
  }
  assert.ok(outcomes.some(state => state.report.annihilated));
  assert.ok(outcomes.slice(2).some(state => state.report.skillLogs === null));

  const tactics = await page.evaluate(() => {
    const { field, army, stage, roll } = window.battleFixture;
    const pos = hexNeighbors(field.col, field.row)[0];
    const cases = [0.01, 0.50].map(luck => {
      const atk = army('wei', '张辽', 3000, { status: 'ambush' });
      const def = army('shu', '魏延', 3000, { pos });
      stage(atk, def);
      // The target spots the ambush. The next draws trigger a real passive
      // duel and select each officer, then the specified roll decides it.
      roll(0.999, 0, 0, 0, luck, 0.5);
      const report = resolveAmbush([atk], [def], 'forest', false);
      return { hit: report.ambushHit, duel: report.passiveDuel?.outcome,
        rows: [atk, def].map(unit => G.genChronicle[unit.squads[0].genName].at(-1).text) };
    });
    const counsel = army('wei', '司马懿', 3600, { status: 'ambush' });
    counsel.squads[0]._classChoice = 'strategist';
    const rebels = army('rebel', '叛军', 1200, { pos });
    stage(counsel, rebels);
    roll(0.01, 0.999, 0.5);
    const unknown = resolveAmbush([counsel], [rebels], 'forest', false);
    return { cases, unknown };
  });
  assert.deepEqual(tactics.cases.map(({ hit, duel }) => [hit, duel]), [[false, 'defWin'], [false, 'draw']]);
  assert.ok(tactics.cases[0].rows.some(row => /不敌而退/.test(row)));
  assert.ok(tactics.cases[1].rows.every(row => /不分胜负/.test(row)));
  assert.ok(tactics.unknown.skillLogs.some(row => row.name === '谋士增幅'));
  assert.deepEqual([tactics.unknown.ambushHit, tactics.unknown.victimCom, tactics.unknown.victimInt], [true, 60, 0]);

  const selected = await page.evaluate(() => {
    const { field, army, stage, roll } = window.battleFixture;
    const pos = hexNeighbors(field.col, field.row)[0];
    Object.assign(HEX_TERRAIN, { [hkey(field.col, field.row)]: 'forest' });
    const ambusher = army('wei', '荀彧', 100, { status: 'ambush' });
    const discoverer = army('shu', '魏延', 15000, { pos, status: 'halt' });
    stage(ambusher, discoverer);
    G.selUnitId = ambusher.id;
    G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
    roll(0.02);
    checkAmbushTriggers();
    return { id: ambusher.id, selected: G.selUnitId };
  });
  assert.equal(selected.id, selected.selected);
  const retreat = page.locator('#bcBtnRetreat');
  assert.match(await retreat.innerText(), /放弃伏击/);
  await retreat.click();
  const report = page.locator('#battleModal');
  await report.waitFor();
  assert.match(await report.locator('#brTitle').innerText(), /伏兵撤退被发现/);
  const routed = await page.evaluate(id => ({
    troops: _currentBattleReport.defLost, active: G.units.some(u => u.id === id),
    selection: G.selUnitId, queued: _battleReports.length, pending: _currentBattleConfirm,
    purged: !document.getElementById('bcFireArea'),
  }), selected.id);
  assert.deepEqual(routed, { troops: 100, active: false, selection: null, queued: 0, pending: null, purged: true });
  await report.locator('button[onclick="closeBattleModal()"]').click();
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
