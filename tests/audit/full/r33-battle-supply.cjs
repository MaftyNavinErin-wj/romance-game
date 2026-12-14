'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r33-battle-supply', async page => {
  const result = await page.evaluate(() => {
    const { army, stage } = window.battleFixture;
    const def = CITY_MAP.xuchang;
    const city = G.cities.xuchang;
    city.fac = 'wei';
    const position = { col: def.q, row: def.r };
    const march = army('wei', '曹操', 1000, { pos: position, status: 'march' });
    const halt = army('wei', '夏侯惇', 1000, { pos: position });
    G.factions.wei._postBuffs = {};
    const demand = [march, halt].map(unit => Math.floor(1000 * getUnitFoodRate(unit)));
    const food = [0, 1].map(extra => {
      const budget = demand[0] + demand[1] - 1 + extra;
      stage(march, halt);
      city.storage = budget;
      halt._noSupplyTurns = getUnitRationTurns(halt) + 3;
      halt.squads[0].troops = 1000;
      processSupplyStatus();
      const lost = processUnitFood();
      return { stock: city.storage, lost: lost.has(halt.id), troops: getUnitTroops(halt),
        rations: halt._noSupplyTurns, firstSupplied: march._noSupplyTurns === 0 };
    });

    const recovering = Object.values(G.cities).filter(candidate => candidate.fac === 'wei');
    for (const candidate of recovering) candidate._supplyRestoreTurns = 2;
    stage(march);
    const restored = [];
    for (let turn = 0; turn < 2; turn++) {
      processSupplyStatus();
      restored.push(isUnitSupplied(march));
    }
    return { food, restored };
  });

  assert.deepEqual(result.food, [
    { stock: 0, lost: true, troops: 0, rations: 7, firstSupplied: true },
    { stock: 0, lost: false, troops: 1000, rations: 0, firstSupplied: true },
  ]);
  assert.deepEqual(result.restored, [false, true]);
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
