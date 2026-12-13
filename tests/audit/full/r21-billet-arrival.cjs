'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r21-billet-arrival');
  try {
    await start214ShuDirect(page);
    const initial = await page.evaluate(() => {
      const city = G.cities.chengdu;
      city.billetPool = [];
      for (const c of Object.values(G.cities)) if (c.id !== city.id && c.fac === 'shu') c.billetPool = [];
      const unit = createUnit({ fac: 'shu', spawnCityId: 'xuchang', squads: [
        { genName: '赵云', type: 'light', troops: 700, maxTroops: 800, morale: 75 },
        { genName: '张飞', type: 'heavy', troops: 1200, maxTroops: 1500, morale: 75 },
      ] });
      unit.level = 13;
      unit.status = 'halt';
      setRetainers('赵云', 700, 'archer');
      setRetainers('张飞', 0);
      G.units = [unit];
      G.selUnitId = unit.id;
      window.billetFixture = { unit, city };
      billetUnit('missing');
      return { id: unit.id, turn: G.turn, distance: hexDist(unit.hq, unit.hr, CITY_MAP.chengdu.q, CITY_MAP.chengdu.r) };
    });
    assert.ok(initial.distance > 5);
    await page.evaluate(id => billetUnit(id), initial.id);
    const selector = page.locator(`[onclick="_confirmBillet('${initial.id}','chengdu')"]`);
    const travelTurns = Math.ceil((initial.distance - 5) / 5);
    assert.match(await selector.innerText(), new RegExp(`行程${travelTurns}旬`));
    await selector.click();
    const received = await page.evaluate(() => {
      const { unit, city } = window.billetFixture;
      const beforeSalary = getBilletSalary('shu');
      const pool = city.billetPool.map(({ genName, type, troops, maxTroops, readyTurn, unitLevel, level }) =>
        [genName ?? null, type, troops, maxTroops, readyTurn, unitLevel ?? level]);
      G.turn = city.billetPool[0].readyTurn;
      return { pool, field: G.units.includes(unit), selected: G.selUnitId, retainer: getRetainers('赵云'),
        beforeSalary, readySalary: getBilletSalary('shu') };
    });
    const arrival = initial.turn + travelTurns;
    assert.deepEqual(received, {
      pool: [['赵云', 'archer', 700, 700, arrival, 13], [null, 'heavy', 1200, 1500, arrival, 13]],
      field: false, selected: null, retainer: 0, beforeSalary: 0, readySalary: 2,
    });
    console.log('PASS billet modal preserves distinct retainers and auxiliaries across distant arrival');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });