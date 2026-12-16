'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r33-battle-salary', async page => {
  const result = await page.evaluate(() => {
    const { army, stage } = window.battleFixture;
    const fid = 'wei';
    const fac = G.factions[fid];
    const city = G.cities.xuchang;
    city.fac = fid;
    for (const candidate of Object.values(G.cities)) candidate.billetPool = [];
    city.billetPool = [{ troops: 1000, readyTurn: G.turn }, { troops: 2000, readyTurn: G.turn + 1 }];
    const march = army(fid, '曹操', 1000, { status: 'march' });
    const halt = army(fid, '夏侯惇', 1000);
    stage(march, halt);
    fac._salaryDebtTurns = 0;
    const snapshot = () => ({ turn: fac._salaryDebtTurns, debt: fac._salaryDebt,
      gold: fac.res.gold, troops: [getUnitTroops(march), getUnitTroops(halt)],
      morale: [march.squads[0].morale, halt.squads[0].morale], billets: city.billetPool.length });
    const fullCost = getFacUnitSalary(fid);
    const billetCost = getBilletSalary(fid);
    fac.res.gold = fullCost - 1;
    processUnitSalary();
    const short = snapshot();
    fac.res.gold = fullCost;
    processUnitSalary();
    const paid = snapshot();
    const missed = [];
    for (let turn = 1; turn <= 15; turn++) {
      processUnitSalary();
      if ([4, 5, 9, 10, 14, 15].includes(turn)) missed.push(snapshot());
    }
    return { fullCost, billetCost, short, paid, missed };
  });

  assert.equal(result.billetCost, 1);
  assert.equal(result.short.debt, 1 / result.fullCost);
  assert.deepEqual(result.short.morale, [74, 79]);
  assert.deepEqual(result.paid, { turn: 0, debt: 0, gold: 0, troops: [1000, 1000], morale: [74, 79], billets: 2 });
  assert.deepEqual(result.missed.map(({ turn, troops, billets }) => [turn, troops, billets]), [
    [4, [1000, 1000], 2], [5, [950, 950], 2], [9, [750, 750], 2], [10, [0, 0], 2],
    [14, [0, 0], 2], [15, [0, 0], 0],
  ]);
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
