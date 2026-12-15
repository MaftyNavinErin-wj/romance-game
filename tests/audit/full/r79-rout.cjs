'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r79-rout', async page => {
  const rows = await page.evaluate(async () => {
    const { army, stage, roll } = battleFixture;
    const coords = u => [u.hq, u.hr];
    const at = p => [p.col, p.row];
    const city = CITY_MAP.xuchang;
    const neighbors = p => hexNeighbors(p.col, p.row);
    const distance = (a, b) => hexDist(...at(a), ...at(b));
    const land = p => !isWaterHex(...at(p)) && getTerrainAt(...at(p)) !== 'impassable';
    const citylessLand = p => land(p) && !HEX_CITY[hkey(...at(p))];
    const gate = { col: city.q, row: city.r };
    const leadHex = neighbors(gate).find(citylessLand);
    const reliefHex = neighbors(leadHex).find(p => citylessLand(p) && distance(p, gate) === 2);
    const flankHex = neighbors(leadHex).find(p => citylessLand(p) && distance(p, reliefHex) > 1);
    if (!leadHex || !reliefHex || !flankHex) throw Error('Missing land relief formation');

    _playBattleCollisionAnim = _playNavalBattleAnim = _playDuelPreludeAnim = async () => {};
    const reset = (player = 'shu') => {
      G.playerFac = G.selFac = player;
      initGame('214');
      _fastForward = false;
      _currentBattleConfirm = _currentBattleReport = null;
      _pendingBattleConfirms.length = 0;
      _aiBattleProcessedThisTurn.clear();
      G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
      G.cities.xuchang.fac = 'wei';
    };
    const describe = unit => ({
      present: G.units.includes(unit),
      troops: getUnitTroops(unit),
      pos: coords(unit),
      status: unit.status,
      siegeTarget: unit.siegeTarget ?? null,
      siegeTurns: unit._siegeTurnCount ?? null,
      ap: unit._apRemaining,
      spent: !!unit._apSpentThisTurn,
      retreated: !!unit._retreatedThisTurn,
      selected: G.selUnitId === unit.id,
      paths: [unit.movePath.length, unit.hexPath.length],
      visible: [...document.querySelectorAll('#unitsLayer g[onclick]')]
        .some(el => el.getAttribute('onclick').startsWith("onUnitLeftClick('" + unit.id + "',")),
    });

    const rows = [];
    for (const [mode, troops, flankFirst, flankTroops = 600] of [
      ['player-retreat', 1, false],
      ['player-retreat', 2, false],
      ['player-retreat', 1200, false],
      ['player-retreat', 1200, null],
      ['player-retreat', 1200, true],
      ['player-full', 1200, false],
      ['player-fight', 100, false],
      ['player-fight', 5000, false],
      ['player-fight', 5000, null],
      ['player-fight', 5000, true],
      ['player-fight', 1, true, 6500],
      ['player-fight', 4, true, 6500],
      ['ai-retreat', 1, false],
      ['ai-retreat', 2, false],
      ['ai-retreat', 1200, null],
      ['ai-retreat', 1200, true],
    ]) {
      reset(mode === 'ai-retreat' ? 'wu' : 'shu');
      const lead = army('shu', '魏延', troops, {
        pos: leadHex, status: 'siege', siegeTarget: 'xuchang',
        _siegeTurnCount: 3, _apRemaining: 0, _apSpentThisTurn: true,
        movePath: ['xuchang'], hexPath: [gate],
      });
      const flank = army('shu', '马谡', flankTroops, { pos: flankHex, _apRemaining: 0 });
      const relief = army('wei', '张辽', 7800, { pos: reliefHex, _apRemaining: 0 });
      const sides = flankFirst ? [flank, lead] : flankFirst === null ? [lead, flank] : [lead];
      stage(relief, ...sides);
      updateFog(G.playerFac);
      renderAll();
      if (mode !== 'ai-retreat') {
        const marker = [...document.querySelectorAll('#unitsLayer g[onclick]')].find(el =>
          el.getAttribute('onclick').startsWith("onUnitLeftClick('" + lead.id + "',"));
        if (marker) marker.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      }
      const before = describe(lead);
      roll(mode === 'player-full' ? .01 : .5);
      const entered = aiInitiateBattle(relief, lead);
      const roster = _currentBattleConfirm?.playerSide.map(u => u.squads[0].genName) ?? null;
      const offered = _currentBattleConfirm ? G._pendingRetreatResult?.retreatResult : null;
      if (mode !== 'ai-retreat') {
        if (!_currentBattleConfirm) throw Error('Named battle did not render');
        if (mode === 'player-fight') roll(.99);
        document.getElementById(mode === 'player-fight' ? 'bcBtnFight' : 'bcBtnRetreat').click();
        await new Promise(resolve => setTimeout(resolve, 0));
      }
      const report = _battleReports[0] ?? _currentBattleReport;
      // AI-only combat is drawn by the turn renderer after decisions finish.
      if (mode === 'ai-retreat') renderAll();
      const after = describe(lead);
      const contact = unitsContact(relief, lead);
      const repeated = aiInitiateBattle(relief, lead);
      const logs = G.logs.filter(l => String(l.msg ?? l.text ?? l).match(/追击|全军覆没|成功撤退/));
      const reliefPos = coords(relief);
      const flankAfter = sides.includes(flank) ? describe(flank) : null;
      rows.push({
        mode, troops, flankFirst, flankTroops, entered, before, offered, after, contact, repeated, roster,
        relief: reliefPos, flank: flankAfter,
        distanceFromCity: hexDist(...coords(lead), ...at(gate)),
        report: report ? {
          type: report.type, atkWins: report.atkWins, annihilated: !!report.annihilated,
          defLost: report.defLost, pursued: !!report.pursued,
        } : null,
        logs,
      });
    }
    return rows;
  });
  assert.equal(rows.length, 16);
  assert.ok(rows.every(row => row.entered && !row.repeated));
  for (const row of rows) {
    const { mode, troops, after, report } = row;
    assert.deepEqual([after.ap, after.spent], [0, true]);
    assert.deepEqual(after.selected, mode.startsWith('player') && after.present);
    if (mode === 'player-fight' && troops === 100) {
      assert.deepEqual([after.present, after.visible, report.annihilated], [false, false, true]);
      continue;
    }
    if (troops === 1) {
      assert.deepEqual([after.troops, after.present, after.visible], [0, false, false], JSON.stringify(row));
      assert.ok(row.logs.some(l => /魏延.*全军覆没/.test(l.msg)));
      assert.ok(!row.logs.some(l => /魏延.*成功撤退/.test(l.msg)));
      continue;
    }
    if (troops === 4) assert.equal(after.troops, 2);
    assert.equal(after.present, true);
    assert.equal(after.retreated, true);
    assert.deepEqual(after.paths, [0, 0]);
    assert.equal(after.status, 'halt');
    if (troops === 2) assert.equal(after.troops, 1);
    assert.deepEqual([after.siegeTarget, after.siegeTurns], [null, 0]);
    if (mode === 'player-retreat' || mode === 'player-full') assert.equal(row.distanceFromCity, 4);
  }
});
module.exports = { run };
if (require.main === module) run().catch(e => { console.error(e); process.exitCode = 1; });
