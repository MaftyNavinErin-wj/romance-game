'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r21-maritime-march');
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const cities = Object.values(CITY_MAP);
      const field = p => !HEX_CITY[hkey(p.col, p.row)] && !isWaterHex(p.col, p.row) &&
        getHexMoveCost(p.col, p.row, 'cavalry') < 999;
      const water = p => !HEX_CITY[hkey(p.col, p.row)] && isWaterHex(p.col, p.row);
      const coast = Object.keys(HEX_TERRAIN).flatMap(key => {
        const [col, row] = key.split(',').map(Number);
        const point = { col, row };
        if (!water(point)) return [];
        const land = hexNeighbors(col, row).filter(field);
        return land.length >= 2 ? [{ water: point, start: land[0], end: land[1] }] : [];
      })[0];
      const port = cities.map(city => ({ city, water: hexNeighbors(city.q, city.r).find(water) })).find(p => p.water);
      const army = createUnit({ fac: 'wei', spawnCityId: 'xuchang', squads: [
        { genName: '曹仁', type: 'cavalry', troops: 1000, maxTroops: 1000, morale: 75 },
      ] });
      G.units = [army];
      const pos = () => [army.hq, army.hr];
      const stage = (from, path, movePath) => Object.assign(army, {
        hq: from.col, hr: from.row, status: 'march', hexPath: path, movePath, siegeTarget: null,
      });
      stage(coast.start, [coast.water, coast.end], []);
      processUnitMovement();
      const embarked = { pos: pos(), status: army.status, path: army.hexPath.slice(), ap: army._apRemaining };
      processUnitMovement();
      const disembarked = { pos: pos(), status: army.status, path: army.hexPath.slice(), ap: army._apRemaining };
      G.cities[port.city.id].fac = 'shu';
      G.diplo['wei-shu'] = { status: 'enemy' };
      G.diplo['shu-wei'] = { status: 'enemy' };
      stage(port.water, [{ col: port.city.q, row: port.city.r }], [port.city.id]);
      processUnitMovement();
      const hostilePort = { pos: pos(), status: army.status, path: army.hexPath.slice(), siege: army.siegeTarget };
      const impassable = hexNeighbors(coast.start.col, coast.start.row)
        .find(p => getHexMoveCost(p.col, p.row, 'cavalry') >= 999);
      let blocked;
      if (impassable) {
        stage(coast.start, [impassable], []);
        processUnitMovement();
        blocked = { pos: pos(), status: army.status, path: army.hexPath.slice() };
      }
      return { coast, port: port.water, embarked, disembarked, hostilePort, blocked };
    });
    const coords = p => [p.col, p.row];
    assert.deepEqual(result.embarked, {
      pos: coords(result.coast.water), status: 'march', path: [result.coast.end], ap: 0,
    });
    assert.deepEqual(result.disembarked, {
      pos: coords(result.coast.end), status: 'halt', path: [], ap: 0,
    });
    assert.deepEqual(result.hostilePort, {
      pos: coords(result.port), status: 'halt', path: [], siege: null,
    });
    if (result.blocked) {
      assert.deepEqual(result.blocked, { pos: coords(result.coast.start), status: 'halt', path: [] });
    }
    console.log('PASS embarkation and landing end AP, and transports cannot blockade an enemy port');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });