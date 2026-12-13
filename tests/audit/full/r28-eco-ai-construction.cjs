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
    Object.assign(fac.res, { gold: 10000, iron: 600, wood: 0, horses: 0 });
    fac._aiBudget = { build: 0 };
    const opening = stock();
    w.aiDoBuild('wei');
    assert.deepEqual(stock(), opening);
    assert.equal(city.buildQueue.length + competitor.buildQueue.length, 0);

    const discounted = Math.floor(defs.wall.levels[0].c.gold * 0.7);
    fac._aiBudget.build = discounted - 1;
    w.aiDoBuild('wei');
    assert.deepEqual(stock(), opening);
    assert.equal(city.buildQueue.length + competitor.buildQueue.length, 0);
    fac._aiBudget.build = discounted;
    w.aiDoBuild('wei');
    const projects = [...city.buildQueue, ...competitor.buildQueue];
    assert.equal(projects.length, 1);
    assert.equal(projects[0].id, 'wall');
    assert.equal(projects[0].turnsLeft, defs.wall.levels[0].t);
    assert.deepEqual(stock(), [10000 - discounted, 0, 0, 0]);
    assert.equal(fac._aiBudget.build, 0);

    g.turn++;
    for (const c of [city, competitor]) c.buildQueue = [];
    fac.res.iron = 600;
    fac._aiBudget.build = discounted;
    const expired = stock();
    w.aiDoBuild('wei');
    assert.deepEqual(stock(), expired);
    assert.equal(city.buildQueue.length + competitor.buildQueue.length, 0);
    assert.equal(fac._aiBudget.build, discounted);
    console.log('PASS AI construction exact budget, second order affordability and decree expiry');
  }, 'shu');
}

if (require.main === module) main().catch(fail);
