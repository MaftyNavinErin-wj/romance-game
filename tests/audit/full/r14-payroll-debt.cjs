'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r14-payroll-debt');
  try {
    await setup(page, 'field');
    const result = await page.evaluate(() => {
      const fid = 'wei';
      const city = G.cities.xuchang;
      const fac = G.factions[fid];
      const army = (genName, troops, maxTroops, status) => Object.assign(createUnit({
        fac: fid, spawnCityId: city.id,
        squads: [{ genName, type: 'heavy', troops, maxTroops, morale: 95 }],
      }), { status });
      const march = army('曹仁', 8005, 10000, 'march');
      const guard = army('满宠', 6005, 8000, 'garrison');
      const force = [march, guard];
      city.storage = 1000000;
      Object.values(G.cities).filter(c => c.fac === fid).forEach(c => { c.billetPool = []; });
      fac._postBuffs = { upkeep: 0.20 };
      fac._tech.researched.add('mil13');
      _techEffectCache = {};
      const start = 10000;
      const cityOnly = () => {
        fac.res.gold = start;
        processFacEconomy();
        return { gold: fac.res.gold, garrison: fac._garSalary };
      };
      G.units = [];
      const noArmy = cityOnly();
      G.units = force;
      const withArmy = cityOnly();
      const charge = getFieldArmySalary(fid);
      processUnitSalary();
      const remainingAfterFullPay = fac.res.gold;
      const totalWithoutBillet = getFacUnitSalary(fid);

      const ready = { id: 'ready', readyTurn: G.turn, troops: 1500 };
      const traveling = { id: 'on-road', readyTurn: G.turn + 1, troops: 1900 };
      city.billetPool = [ready, traveling];
      const beforeArrival = getFacUnitSalary(fid);
      G.turn++;
      const afterArrival = getFacUnitSalary(fid);

      const snap = () => ({
        troops: force.map(u => u.squads[0].troops),
        morale: force.map(u => u.squads[0].morale),
        debt: fac._salaryDebt,
        turns: fac._salaryDebtTurns,
        gold: fac.res.gold,
        pool: city.billetPool.map(bp => bp.id),
      });
      function pay(gold) {
        fac.res.gold = gold;
        processUnitSalary();
        return snap();
      }
      const fullWages = charge + 5;
      const halfway = pay(fullWages / 2);
      fac.res.gold = 100;
      const reinforceHalfway = getReinforcementPreview(guard);
      const short = pay(1);
      fac.res.gold = 100;
      const reinforceShort = getReinforcementPreview(guard);
      const recovered = pay(fullWages);

      const unpaid = [];
      for (let i = 0; i < 10; ++i) {
        G.turn++;
        unpaid.push(pay(0));
      }
      G.units = [];
      const noFieldArmy = pay(5);
      // Replay the branch where an incoming army means the treasury still owes field salaries.
      fac._salaryDebtTurns = 10;
      const incoming = [];
      for (let i = 0; i < 5; ++i) {
        G.turn++;
        const newcomer = army('徐晃', 1000, 1000, 'garrison');
        G.units = [newcomer];
        incoming.push({ ...pay(0), newTroops: getUnitTroops(newcomer) });
      }
      return { noArmy, withArmy, charge, remainingAfterFullPay, totalWithoutBillet, noFieldArmy, incoming,
        beforeArrival, afterArrival, halfway, short, recovered, unpaid,
        reinforceHalfway: [reinforceHalfway.debtStops, reinforceHalfway.squads[0].recover],
        reinforceShort: [reinforceShort.debtStops, reinforceShort.squads[0].recover] };
    });
    const charge = Math.floor(8005 * 0.008 * 1.15) + Math.floor(6005 * 0.008 * 1.15);
    assert.deepEqual(result.withArmy, result.noArmy);
    assert.ok(result.withArmy.garrison > 0);
    assert.equal(result.charge, charge);
    assert.equal(result.remainingAfterFullPay, result.withArmy.gold - charge);
    assert.equal(result.totalWithoutBillet, charge);
    assert.equal(result.beforeArrival, charge + 2);
    assert.equal(result.afterArrival, charge + 5);
    assert.deepEqual(result.halfway, { troops: [8005, 6005], morale: [84, 89], debt: 0.5,
      turns: 1, gold: 0, pool: ['ready', 'on-road'] });
    assert.equal(result.reinforceHalfway[0], false);
    assert.ok(result.reinforceHalfway[1] > 0);
    assert.deepEqual(result.reinforceShort, [true, 0]);
    assert.equal(result.short.turns, 2);
    assert.deepEqual(result.recovered, { ...result.short, debt: 0, turns: 0 });
    assert.deepEqual(result.unpaid.map(s => s.turns), Array.from({ length: 10 }, (_, i) => i + 1));
    for (const [i, state] of result.unpaid.entries()) {
      const turns = i + 1;
      const rounds = Math.max(0, turns - 4);
      const remaining = turns < 10 ? [8005 - rounds * 500, 6005 - rounds * 400] : [0, 0];
      assert.deepEqual(state.troops, remaining, `troops after ${turns} unpaid turns`);
      assert.ok(state.morale.every(morale => morale >= 5));
      assert.deepEqual(state.pool, turns < 15 ? ['ready', 'on-road'] : [], `billet pool after turn ${turns}`);
      assert.equal(state.gold, 0);
    }
    assert.deepEqual(result.unpaid[0].morale, [50, 65]);
    assert.deepEqual(result.unpaid[9].morale, [5, 5]);
    assert.equal(result.noFieldArmy.turns, 0);
    assert.deepEqual(result.noFieldArmy.pool, ['ready', 'on-road']);
    assert.deepEqual(result.incoming.map(s => s.turns), [11, 12, 13, 14, 15]);
    assert.ok(result.incoming.every(s => s.newTroops === 0));
    assert.ok(result.incoming.slice(0, 4).every(s => s.pool.length === 2));
    assert.deepEqual(result.incoming.at(-1).pool, []);
    console.log('PASS payroll charges field armies once and applies debt, desertion, and billet thresholds');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });

