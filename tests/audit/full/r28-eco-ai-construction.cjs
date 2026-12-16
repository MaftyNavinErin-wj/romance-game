'use strict';

const assert = require('node:assert/strict');
const { runEconomyCase, fail } = require('../economy-case.cjs');

async function main() {
  await runEconomyCase((w, g) => {
    const fac = g.factions.wei;
    const city = g.cities.nanyang;
    const competitor = g.cities.xinye;
    const defs = w.eval('BLDS');
    const resources = ['gold', 'iron', 'wood', 'horses'];
    const stock = () => resources.map(key => fac.res[key]);
    city.fac = 'wei';
    competitor.fac = 'wei';
    const myCities = Object.values(g.cities).filter(c => c.fac === 'wei');
    for (const c of myCities) {
      Object.assign(c, { pop: 90000, buildings: {},
        buildQueue: [{ id: 'farm', targetLevel: 1, turnsLeft: 4, totalTurns: 4 }],
        storage: 0, garrison: 0, billetPool: [] });
    }
    city.buildQueue = [];
    competitor.buildQueue = [];
    for (const c of [city, competitor]) Object.assign(c.buildings, { barracks: 3, workshop: 3 });
    g.units = [];
    g.courtDecrees = [{ fid: 'wei', buffKey: 'milBuildCost', effectVal: -0.3, expiresAt: g.turn + 1 }];
    Object.assign(fac.res, { wood: 0, horses: 0 });
    fac._aiBudget = { build: 0 };
    function reject(gold, iron, build, reason) {
      Object.assign(fac.res, { gold, iron });
      fac._aiBudget.build = build;
      const before = stock();
      w.aiDoBuild('wei');
      assert.deepEqual(stock(), before, reason);
      assert.equal(city.buildQueue.length + competitor.buildQueue.length, 0, reason);
      assert.equal(fac._aiBudget.build, build, reason);
    }

    const cost = defs.wall.levels[0].c;
    const discounted = Math.floor(cost.gold * 0.7);
    reject(discounted, cost.iron, 0, 'no construction budget');
    reject(discounted, cost.iron, discounted - 1, 'budget one gold below the discounted cost');
    reject(discounted - 1, cost.iron, discounted, 'treasury one gold below the discounted cost');
    reject(discounted, cost.iron - 1, discounted, 'the decree does not reduce the iron cost');

    function buildAtExactCost(gold) {
      Object.assign(fac.res, { gold, iron: cost.iron });
      fac._aiBudget.build = gold;
      w.aiDoBuild('wei');
      const projects = [...city.buildQueue, ...competitor.buildQueue];
      assert.equal(projects.length, 1, 'only one city can spend the shared gold and iron');
      assert.equal(projects[0].id, 'wall');
      assert.equal(projects[0].turnsLeft, defs.wall.levels[0].t);
      assert.deepEqual(stock(), [0, 0, 0, 0]);
      assert.equal(fac._aiBudget.build, 0);
    }
    buildAtExactCost(discounted);

    g.turn++;
    for (const c of [city, competitor]) c.buildQueue = [];
    reject(discounted, cost.iron, discounted, 'the decree has expired');
    reject(cost.gold - 1, cost.iron, cost.gold, 'regular price is one gold short');
    buildAtExactCost(cost.gold);
    console.log('PASS AI construction checks and charges the exact regular and discounted costs');
  }, 'shu');
}

if (require.main === module) main().catch(fail);
