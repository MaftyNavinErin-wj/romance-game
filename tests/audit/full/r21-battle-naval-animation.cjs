'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r21-battle-naval-animation', async page => {
  const info = await page.evaluate(() => {
    const { tile, army, stage, roll, at } = window.battleFixture;
    const water = tile('water', ({ col, row }) =>
      hexNeighbors(col, row).some(p => getTerrainAt(p.col, p.row) === 'water'));
    const approach = hexNeighbors(water.col, water.row).find(p => getTerrainAt(p.col, p.row) === 'water');
    if (!water || !approach) throw new Error('No adjacent navigable water tiles');
    const atk = army('wu', '周瑜', 9000, { pos: approach, type: 'archer' });
    const def = army('shu', '魏延', 4300, { pos: water, type: 'heavy', _retreatedThisTurn: true });
    atk.squads[0]._xiaoyi_atk = 1.05;
    stage(atk, def);
    G.diplo['wu-shu'].status = G.diplo['shu-wu'].status = 'enemy';
    window.battleAudit.layers.length = 0;
    roll(0.5);
    _resolveBattleEngagement([atk], [def], '水路交战查验');
    const queue = _pendingBattleAnimations[0];
    const before = { kind: queue.kind, sameReport: queue.report === _battleReports[0],
      states: [atk, def].map(u => queue.posSnap[u.id]) };
    const original = [at(approach), at(water)];
    const temporaryRemoved = [atk, def].every(u => !u._isNavalBattle && u.squads.every(sq => !sq._navalApt));
    // A report requested before the queued animation may not surface early.
    showNextBattleReport();
    const blocked = _currentBattleReport === null;

    return { before, original, temporaryRemoved, blocked, types: [atk.squads[0].type, def.squads[0].type],
      restored: atk.squads[0]._xiaoyi_atk };
  });
  assert.deepEqual(info.before, { kind: 'naval', sameReport: true,
    states: info.original.map(([hq, hr], index) => ({ hq, hr, troops: index === 0 ? 9000 : 4300 })) });
  assert.equal(info.temporaryRemoved, true);
  assert.equal(info.blocked, true);
  assert.deepEqual(info.types, ['archer', 'heavy']);
  assert.equal(info.restored, 1.05);
  await page.evaluate(() => _drainPendingBattleAnimations());
  const close = page.locator('#battleModal button[onclick="closeBattleModal()"]');
  await close.waitFor();
  const after = await page.evaluate(() => ({
    layerSeen: window.battleAudit.layers.includes('naval-anim-layer'),
    animate: _pendingBattleAnimations.length, reports: _battleReports.length, isNaval: _currentBattleReport.isNaval,
  }));
  assert.deepEqual(after, { layerSeen: false, animate: 0, reports: 0, isNaval: true });
  await close.click();
  assert.equal(await page.evaluate(() => _currentBattleReport), null);
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
