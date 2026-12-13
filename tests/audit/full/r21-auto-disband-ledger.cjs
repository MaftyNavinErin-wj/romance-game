'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r21-auto-disband-ledger');
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = 'wei';
      const fac = G.factions[fid];
      const city = G.cities.xuchang;
      const squad = (genName, troops) => ({ genName, type: 'light', troops, maxTroops: troops, morale: 75 });
      const army = (squads, status = 'garrison', level = 1) =>
        Object.assign(createUnit({ fac: fid, spawnCityId: city.id, squads }), { status, level });
      const kept = army([squad('曹洪', 5000)]);
      const tiny = army([squad('曹仁', 60), squad('夏侯渊', 39)]);
      const ordinary = army([squad('满宠', 100)]);
      const elder = army([squad('张辽', 500)], 'garrison', BILLET_LEVEL_THRESHOLD);
      const active = army([squad('徐晃', 200)], 'siege');
      const names = [kept, tiny, ordinary, elder, active].flatMap(u => u.squads.map(sq => sq.genName));
      for (const name of names) setRetainers(name, 30, 'light');
      G.units = [kept, tiny, ordinary, elder, active];
      const reserveCities = getBilletCities(fid).map(id => G.cities[id]);
      for (const entry of reserveCities) entry.billetPool = [];
      fac.res.gold = 0;
      const read = () => ({ field: G.units.map(u => [u.squads[0].genName, getUnitTroops(u), u.status]),
        ledgers: names.map(getRetainers),
        pool: reserveCities.flatMap(c => c.billetPool).map(e => [e.genName ?? null, e.troops]) });
      fac._salaryDebtTurns = 2;
      aiDoDisband(fid);
      const early = read();
      fac._salaryDebtTurns = 3;
      aiDoDisband(fid);
      return { early, late: read() };
    });
    assert.deepEqual(result.early, {
      field: [['曹洪', 5000, 'garrison'], ['满宠', 100, 'garrison'], ['张辽', 500, 'garrison'], ['徐晃', 200, 'siege']],
      ledgers: [30, 0, 0, 30, 30, 30], pool: [],
    });
    assert.deepEqual(result.late, {
      field: [['曹洪', 5000, 'garrison'], ['徐晃', 200, 'siege']],
      ledgers: [30, 0, 0, 0, 0, 30], pool: [['张辽', 30], [null, 470]],
    });
    console.log('PASS automatic AI disband clears removed retainers and keeps active and billeted troops');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });