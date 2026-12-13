'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r21-battle-siege-breakout', async page => {
  const result = await page.evaluate(() => {
    const { army, stage, roll } = window.battleFixture;
    const city = G.cities.xuchang;
    const { q, r } = CITY_MAP[city.id];
    const pos = { col: q, row: r };
    const approaches = hexNeighbors(q, r).filter(({ col, row }) =>
      !isWaterHex(col, row) && HEX_TERRAIN[hkey(col, row)] !== 'impassable');
    const attackers = army('shu', '魏延', 22000, { pos: approaches[0], status: 'siege',
      siegeTarget: city.id, _siegeTurnCount: 4, _apRemaining: 6 });
    const breakout = army('wei', '典韦', 1400, { pos, status: 'garrison' });
    const routed = army('wei', '陈群', 1200, { pos, status: 'garrison' });
    city.garrison = 450;
    city.siegeDecay = 0.7;
    G.factions.shu.ethos.military = 0;
    delete G._cityChangeLog;
    stage(attackers, breakout, routed);
    G.selUnitId = routed.id;
    roll(0.999);
    // The battle's main garrison consists only of the city guard. Two
    // reserve units still inside the city must resolve their own breakout.
    const battle = resolveSiegeBattle([attackers], [], city, city.name);
    return { report: battle, owner: city.fac, garrison: city.garrison, siegeDecay: city.siegeDecay,
      cityLog: G._cityChangeLog.at(-1), turn: G.turn, ap: attackers._apRemaining,
      attacker: [attackers.hq, attackers.hr, attackers.status], cityPos: [q, r],
      breakout: [getUnitTroops(breakout), G.units.includes(breakout), getUnitNodeId(breakout), !!breakout._breakoutRetreat],
      routed: [getUnitTroops(routed), G.units.includes(routed), G.selUnitId] };
  });
  assert.equal(result.report.atkWins, true);
  assert.equal(result.report.defTroops, 450);
  assert.deepEqual(result.report.breakoutReports, [
    { name: '典韦', success: true, lossRate: 40 },
    { name: '陈群', success: false, lossRate: 100 },
  ]);
  assert.deepEqual(result.attacker, [...result.cityPos, 'garrison']);
  assert.deepEqual([result.owner, result.garrison, result.siegeDecay, result.ap], ['shu', 0, 0, 0]);
  assert.deepEqual(result.cityLog, { turn: result.turn, cityId: 'xuchang', from: 'wei', to: 'shu' });
  assert.deepEqual(result.breakout, [840, true, null, false]);
  assert.deepEqual(result.routed, [0, false, null]);
  assert.equal(result.report._siegeAftermathCityId, null);
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
