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

  const fast = await page.evaluate(() => {
    const { field, army, stage, roll } = window.battleFixture;
    const contact = hexNeighbors(field.col, field.row)[0];
    const player = army('wei', '张辽', 8000);
    const opponent = army('shu', '魏延', 800, { pos: contact, _retreatedThisTurn: true });
    const reserve = army('wei', '许褚', 8000, { status: 'garrison' });
    stage(player, opponent, reserve);
    G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
    roll(0.5);
    _fastForward = true;
    try {
      _pendingBattleConfirms.push({ playerSide: [player], enemySide: [opponent], playerIsAttacker: true,
        nodeLabel: '快进查验' });
      _showNextBattleConfirm();
      const waiting = _battleReports.length;
      const read = () => [player.exp, reserve.exp];
      const before = read();
      showNextBattleReport();
      const after = read();
      showNextBattleReport();
      return { waiting, before, after, repeat: read(), confirmation: _currentBattleConfirm,
        report: _currentBattleReport, queue: _battleReports.length,
        visible: document.getElementById('battleModal').style.display === 'flex' };
    } finally {
      _fastForward = false;
    }
  });
  assert.equal(fast.waiting, 1);
  assert.ok(fast.after[0] > fast.before[0]);
  assert.equal(fast.after[1], fast.before[1]);
  assert.deepEqual(fast.repeat, fast.after);
  assert.deepEqual([fast.confirmation, fast.report, fast.queue, fast.visible], [null, null, 0, false]);

  const playerShips = await page.evaluate(() => {
    const { tile, army, stage, roll } = window.battleFixture;
    const water = tile('water', ({ col, row }) =>
      hexNeighbors(col, row).some(p => getTerrainAt(p.col, p.row) === 'water'));
    const approach = hexNeighbors(water.col, water.row).find(p => getTerrainAt(p.col, p.row) === 'water');
    const atk = army('wei', '张辽', 7000, { pos: approach });
    const def = army('shu', '魏延', 7000, { pos: water });
    stage(atk, def);
    G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
    const cost = getFireCost('wei');
    Object.assign(G.factions.wei.res, { gold: cost.gold, wood: cost.wood - 1 });
    _aiBattleProcessedThisTurn.clear();
    updateFog('wei');
    const center = hexToPixel(approach.col, approach.row);
    _mapScale = 3;
    _mapTx = 480 - center.x * _mapScale;
    _mapTy = 370 - center.y * _mapScale;
    renderAll();
    // Simulate a stale layer from an interrupted animation, then use the
    // real water-battle controls to verify animation startup removes it.
    const stale = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    stale.classList.add('naval-anim-layer');
    stale.id = 'stale-naval-audit';
    document.getElementById('mapRoot').appendChild(stale);
    window.battleAudit.layers.length = 0;
    roll(0.999);
    return { atk: atk.id, def: def.id, cost };
  });
  const flag = id => page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${id}',"]`);
  await flag(playerShips.atk).click();
  await flag(playerShips.def).click();
  const lock = page.locator('#bcNavalFireCheck');
  assert.equal(await lock.isDisabled(), true);
  assert.match(await page.locator('#bcNavalFireArea').innerText(), /资源不足/);
  await page.locator('#bcBtnFight').click();
  await close.waitFor();
  const settled = await page.evaluate(() => ({
    gold: G.factions.wei.res.gold, wood: G.factions.wei.res.wood,
    stale: !!document.getElementById('stale-naval-audit'), seen: window.battleAudit.layers.includes('naval-anim-layer'),
    fire: _currentBattleReport.fireResult,
  }));
  assert.deepEqual(settled, { gold: playerShips.cost.gold, wood: playerShips.cost.wood - 1,
    stale: false, seen: true, fire: null });
  await close.click();
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
