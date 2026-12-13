'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r21-supply-blockade');
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = 'shu';
      const city = G.cities.chengdu;
      for (const c of Object.values(G.cities)) if (c.id !== city.id && c.fac === fid) c.fac = 'none';
      delete city.gentry; // Legacy city data without a stored gentry modifier.
      const origin = CITY_MAP[city.id];
      const k = hkey(origin.q, origin.r);
      const neighbor = hexNeighbors(origin.q, origin.r).find(({ col, row }) => {
        const key = hkey(col, row);
        return !HEX_CITY[key] && ['plain', 'road', 'forest', 'hill'].includes(getTerrainAt(col, row));
      });
      const blockedKey = hkey(neighbor.col, neighbor.row);
      const army = (fac, name, troops) => createUnit({ fac, spawnCityId: city.id, squads: [
        { genName: name, type: 'light', troops, maxTroops: troops, morale: 80 },
      ] });
      const player = army(fid, '赵云', 1000);
      const enemy = army('wei', '曹仁', 1000);
      Object.assign(enemy, { hq: neighbor.col, hr: neighbor.row });
      G.units = [player, enemy];
      G.diplo['shu-wei'] = { status: 'enemy' };
      G.diplo['wei-shu'] = { status: 'enemy' };
      G.fog[fid] = { [blockedKey]: 0 };
      processSupplyStatus();
      city._supplyRestoreTurns = 2;
      const restoring = buildSupplyMap(fid);
      processSupplyStatus();
      const secondTurn = buildSupplyMap(fid);
      processSupplyStatus();
      const hidden = buildSupplyMap(fid);
      G.fog[fid][blockedKey] = 2;
      const cache = buildSupplyMap(fid) === hidden;
      processSupplyStatus();
      const visible = buildSupplyMap(fid);
      city.storage = 5;
      const oldBuff = G.factions[fid]._postBuffs;
      G.factions[fid]._postBuffs = { ...oldBuff, foodCost: 0 };
      player.status = 'halt';
      player._extraRations = 1;
      G.units = [player];
      const turns = [];
      const sample = () => [city.storage, player._noSupplyTurns, getUnitTroops(player), player.squads[0].morale];
      processUnitFood();
      turns.push(sample());
      city.storage = 7;
      processUnitFood();
      turns.push(sample());
      const extrasReset = !Object.hasOwn(player, '_extraRations');
      let wasStarved;
      for (let step = 1; step <= 7; step++) {
        wasStarved = processUnitFood().has(player.id);
        turns.push(sample());
      }
      const rebelSupply = isUnitSupplied({ fac: 'rebel', hq: -1, hr: -1, squads: [] });
      return { restored: city._supplyRestoreTurns, restoring: Object.keys(restoring).length,
        secondTurn: Object.keys(secondTurn).length, hidden: hidden[blockedKey] >= 0, source: hidden[k] >= 11,
        enemyBlocked: !Object.hasOwn(visible, blockedKey), cache, turns, extrasReset, wasStarved, rebelSupply };
    });
    assert.deepEqual(result, {
      restored: 0, restoring: 0, secondTurn: 0, hidden: true, source: true, enemyBlocked: true, cache: true,
      turns: [[0, 1, 1000, 80], [0, 0, 1000, 80], [0, 1, 1000, 80], [0, 2, 1000, 80],
        [0, 3, 1000, 80], [0, 4, 900, 60], [0, 5, 800, 35], [0, 6, 700, 5], [0, 7, 0, 5]],
      extrasReset: true, wasStarved: true, rebelSupply: true,
    });
    console.log('PASS supply source restoration, visible blockade and starvation ledger');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });