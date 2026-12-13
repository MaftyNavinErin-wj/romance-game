'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r21-siege-decay');
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const city = G.cities.xuchang;
      const c = CITY_MAP[city.id];
      const fields = hexNeighbors(c.q, c.r).filter(({ col, row }) =>
        !isWaterHex(col, row) && !HEX_CITY[hkey(col, row)] && getHexMoveCost(col, row, 'heavy') < 999);
      G.diplo['wei-shu'] = { status: 'enemy' };
      G.diplo['shu-wei'] = { status: 'enemy' };
      const army = (fac, name, type, troops) => createUnit({ fac, spawnCityId: city.id, squads: [
        { genName: name, type, troops, maxTroops: troops, morale: 75 },
      ] });
      const attackers = army('shu', '赵云', 'siege', 4000);
      Object.assign(attackers, { hq: fields[0].col, hr: fields[0].row, status: 'siege',
        siegeTarget: city.id, _siegeTurnCount: 0 });
      const guard = army('wei', '满宠', 'heavy', 1000);
      const relief = army('wei', '曹仁', 'cavalry', 1000);
      Object.assign(relief, { hq: fields[1].col, hr: fields[1].row, status: 'march',
        hexPath: [{ col: c.q, row: c.r }], movePath: [city.id] });
      const neutral = G.cities.chengdu;
      neutral.siegeDecay = 0.22;
      city.garrison = 3000;
      city.siegeDecay = 0;
      G.units = [attackers, guard];
      const initialDef = getSiegeDefMult(city);
      processSiegeDecay();
      const first = { decay: city.siegeDecay, turns: attackers._siegeTurnCount, def: getSiegeDefMult(city) };
      processSiegeDecay();
      const second = { decay: city.siegeDecay, turns: attackers._siegeTurnCount };
      G.units.push(relief);
      processUnitMovement();
      const arrival = [getUnitNodeId(relief), relief.status, relief._arrivedThisTurn, relief.hexPath.length];
      processSiegeDecay();
      const relieved = [city.siegeDecay, attackers._siegeTurnCount, getSiegeDefMult(city)];
      cancelSiege(attackers.id);
      processSiegeDecay();
      return { initialDef, first, second, arrival, relieved, untouched: neutral.siegeDecay,
        cancelled: [attackers.status, attackers.siegeTarget, attackers._siegeTurnCount] };
    });
    const k = 0.35 * 1.3 * 0.7;
    assert.ok(Math.abs(result.first.decay - (1 - Math.exp(-k))) < 1e-9);
    assert.ok(Math.abs(result.second.decay - (1 - Math.exp(-2 * k))) < 1e-9);
    assert.equal(result.first.turns, 1);
    assert.equal(result.second.turns, 2);
    assert.ok(result.first.def < result.initialDef);
    assert.deepEqual(result.arrival, ['xuchang', 'garrison', true, 0]);
    assert.deepEqual(result.relieved, [0, 3, result.initialDef]);
    assert.equal(result.untouched, 0.22);
    assert.deepEqual(result.cancelled, ['halt', null, 0]);
    console.log('PASS siege-equipment decay, stationed defender bonus and arriving relief');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });