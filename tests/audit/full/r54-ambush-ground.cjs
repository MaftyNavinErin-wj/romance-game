'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r54-ambush-ground', async page => {
  const rows = await page.evaluate(() => {
    const { stage, army, roll, at } = battleFixture;
    _fastForward = true;
    delete G.fog.wei;
    Object.assign(G.factions.wei.res, { gold: 0, wood: 0 });
    const cases = [
      ['order', 'wuwei', 7, 12], ['response', 'wuwei', 7, 12],
      ['march', 'nanyang', 41, 28], ['order', 'bohai', 61, 13], ['march', 'youzhou', 59, 9],
    ];
    return cases.map(([entry, city, x, y]) => {
      roll(0.5);
      const { q: col, r: row } = CITY_MAP[city];
      const unit = army('wei', '荀彧', 4000, { pos: { col, row }, status: 'garrison',
        type: 'cavalry', _aiRole: 'defend', _aiTarget: city });
      const enemy = army('shu', '张飞', 3500, { pos: { col: x, row: y }, type: 'cavalry' });
      stage(unit, enemy);
      if (entry === 'response') aiDefendResponse('wei');
      else aiExecuteOrders('wei');
      const initial = unit.status;
      for (let i = 0; i < 5 && unit.status === 'march'; i++) processUnitMovement();
      const { hq, hr, status } = unit;
      const log = G.logs.find(l => l.msg.includes('设伏'))?.msg;
      // Bring the same enemy into contact without changing the chosen ambush tile.
      const neighbor = hexNeighbors(hq, hr).find(p => !isWaterHex(...at(p)) &&
        !HEX_CITY[hkey(...at(p))] && getHexMoveCost(...at(p), 'cavalry') < 999);
      [enemy.hq, enemy.hr] = at(neighbor);
      checkAmbushTriggers();
      autoResolvePendingBattle(_pendingBattleConfirms.shift());
      const report = _battleReports[0];
      return { entry, city, initial, status, log, tile: [hq, hr],
        ground: getTerrainAt(hq, hr), reported: report?.terrainType };
    });
  });
  console.log(JSON.stringify(rows));
  for (const row of rows) {
    assert.equal(row.initial, row.entry === 'march' ? 'march' : 'ambush');
    assert.equal(row.status, 'ambush');
    const expected = ['bohai', 'youzhou'].includes(row.city) ? 'forest' : 'mountain';
    assert.equal(row.ground, expected);
    assert.equal(row.reported, expected);
    assert.match(row.log, expected === 'forest' ? /林地/ : /山地/);
  }
});
module.exports = { run };
if (require.main === module) run().catch(e => { console.error(e); process.exitCode = 1; });
