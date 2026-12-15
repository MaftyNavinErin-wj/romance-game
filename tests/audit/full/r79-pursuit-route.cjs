'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r79-pursuit-route', async page => {
  const rows = await page.evaluate(async () => {
    const { army, stage, roll, field, at } = battleFixture;
    const city = CITY_MAP.xuchang;
    const gate = { col: city.q, row: city.r };
    const dry = p => !isWaterHex(...at(p)) && getTerrainAt(...at(p)) !== 'impassable';
    const distance = (a, b) => hexDist(...at(a), ...at(b));
    const key = p => hkey(...at(p));
    const around = p => hexNeighbors(...at(p));
    const click = unit => {
      const marker = [...document.querySelectorAll('#unitsLayer g[onclick]')].find(el =>
        el.getAttribute('onclick').startsWith("onUnitLeftClick('" + unit.id + "',"));
      if (!marker) throw Error('Map flag missing for ' + unit.squads[0].genName);
      marker.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    };
    _playBattleCollisionAnim = _playNavalBattleAnim = _playDuelPreludeAnim = async () => {};
    const out = [];
    for (const mode of ['rebase', 'arrive-field', 'arrive-city', 'leave-city-with-path']) {
      G.playerFac = G.selFac = 'wei';
      initGame('214');
      _fastForward = false;
      _currentBattleConfirm = _currentBattleReport = null;
      _pendingBattleConfirms.length = 0;
      _aiBattleProcessedThisTurn.clear();
      G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
      G.cities.xuchang.fac = 'wei';
      const leavingCity = mode === 'leave-city-with-path';
      const retreatStart = mode === 'arrive-city' ? gate : leavingCity ? around(gate).find(dry) : field;
      const pursueStart = leavingCity ? gate : around(retreatStart).find(dry);
      const end = mode === 'rebase' || leavingCity ? around(pursueStart).find(p =>
        dry(p) && !HEX_CITY[key(p)] && distance(p, retreatStart) === (leavingCity ? 1 : 2)) : retreatStart;
      if (!pursueStart || !end) throw Error('Missing natural pursuit formation');
      const route = hexAstar(...at(pursueStart), ...at(end), 'heavy', 'wei').path.slice(1);
      if (route.length !== 1) throw Error('Starting route is not one valid step');
      const pursuer = army('wei', '张辽', 7800, {
        pos: pursueStart, status: leavingCity ? 'garrison' : 'march', _apRemaining: 0, _apSpentThisTurn: true,
        hexPath: route, movePath: mode === 'arrive-city' ? ['xuchang'] : [],
      });
      const retreat = army('shu', '魏延', 800, { pos: retreatStart, _apRemaining: 0 });
      stage(pursuer, retreat);
      updateFog('wei');
      renderAll();
      click(pursuer);
      roll(.5);
      click(retreat);
      await new Promise(resolve => setTimeout(resolve, 150));
      if (!_currentBattleConfirm || _currentBattleConfirm.siegeBattle) throw Error('Missing normal field confirmation');
      document.getElementById('bcBtnFight').click();
      await new Promise(resolve => setTimeout(resolve, 0));
      const pos = { col: pursuer.hq, row: pursuer.hr };
      const legs = [pos, ...pursuer.hexPath];
      out.push({
        mode, pursuer: at(pos), retreatStart: at(retreatStart), dest: at(end),
        status: pursuer.status, ap: pursuer._apRemaining, spent: pursuer._apSpentThisTurn,
        legs: legs.map(at), jumps: legs.slice(1).map((leg, i) => distance(legs[i], leg)),
        movePath: pursuer.movePath, retreatTroops: getUnitTroops(retreat), retreated: retreat._retreatedThisTurn,
        reports: _battleReports.length + Number(!!_currentBattleReport),
      });
    }
    return out;
  });
  for (const row of rows) {
    console.log(JSON.stringify(row));
    assert.deepEqual(row.pursuer, row.retreatStart);
    assert.deepEqual([row.ap, row.spent, row.retreated, row.reports], [0, true, true, 0]);
    assert.ok(row.retreatTroops > 0 && row.retreatTroops < 800);
  }
  assert.deepEqual(rows.map(row => row.status), ['march', 'halt', 'garrison', 'halt']);
  assert.deepEqual(rows[0].jumps, [1, 1]);
  assert.deepEqual(rows[0].legs.at(-1), rows[0].dest);
  assert.deepEqual(rows.slice(1).map(row => row.jumps), [[], [], [1]]);
  assert.deepEqual(rows[2].movePath, ['xuchang']);
});
module.exports = { run };
if (require.main === module) run().catch(e => { console.error(e); process.exitCode = 1; });
