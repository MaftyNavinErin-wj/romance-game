'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r35-mil-reinforcement-food', async page => {
  const result = await page.evaluate(() => {
    const { army, stage } = window.battleFixture;
    const city = G.cities.xuchang;
    const pos = { col: CITY_MAP.xuchang.q, row: CITY_MAP.xuchang.r };
    Object.assign(city, { fac: 'wei', pop: 100000, popQuality: 100, tags: [], garrison: 5000, buildings: {},
      billetPool: [], base: { food: 0, gold: 0, wood: 0, iron: 0, horses: 0 } });
    const fac = G.factions.wei;
    fac._salaryDebt = 0;
    fac._postBuffs = {};
    fac.policyId = 'bal';
    const net = getCityFoodNet(city);
    const bands = [1.99, 2, 4.99, 5].map(turns => {
      city.storage = -net * turns;
      fac.res.gold = 200;
      const unit = army('wei', '夏侯惇', 0, { pos, squads: [
        { genName: '夏侯惇', type: 'light', troops: 900, maxTroops: 2000, morale: 75 },
      ] });
      stage(unit);
      const { nearCity, limit, recover, goldCost } = (() => {
        const preview = getReinforcementPreview(unit);
        return { nearCity: preview.nearCity.id, ...preview.squads[0] };
      })();
      const before = { level: unit.level, troops: getUnitTroops(unit), stock: city.storage };
      const actualTurns = getCityFoodTurns(city);
      processReinforcement();
      return { nearCity, actualTurns, limit, recover, goldCost, gained: getUnitTroops(unit) - before.troops,
        spent: 200 - fac.res.gold, stockChange: city.storage - before.stock, levelChanged: unit.level !== before.level };
    });
    return { net, bands };
  });

  assert.equal(result.net, -60);
  for (const [index, [turns, multiplier]] of [[1.99, 0], [2, 0.5], [4.99, 0.5], [5, 1]].entries()) {
    const actual = result.bands[index];
    const fullLimit = result.bands[3].limit;
    assert.ok(fullLimit >= 200 && fullLimit < 1100);
    const expected = Math.floor(fullLimit * multiplier);
    assert.equal(actual.nearCity, 'xuchang');
    assert.ok(Math.abs(actual.actualTurns - turns) < 1e-9);
    assert.deepEqual([actual.limit, actual.recover, actual.gained, actual.stockChange], [expected, expected, expected, 0]);
    assert.equal(actual.goldCost, expected * 0.05);
    assert.ok(Math.abs(actual.spent - actual.goldCost) < 1e-9);
    if (expected === 0) assert.equal(actual.levelChanged, false);
  }
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
