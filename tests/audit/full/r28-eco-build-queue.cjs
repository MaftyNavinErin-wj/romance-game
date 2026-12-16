'use strict';

const assert = require('node:assert/strict');
const { runEconomyCase, near, fail } = require('../economy-case.cjs');

async function main() {
  await runEconomyCase((w, g) => {
    const city = g.cities.chengdu;
    const fac = g.factions.shu;
    const defs = w.eval('GEN_MAP');
    const gov = g.generals.shu.find(gen => gen.role !== 'ruler' && defs[gen.name].pol >= 75);
    const costs = { gold: 560, iron: 600 };
    const orders = { type: 'build', city: city.id, building: 'wall' };
    const action = data => w.executeClaudeActions('shu', [data]).executed;
    const read = () => ({ gold: fac.res.gold, iron: fac.res.iron, queued: city.buildQueue.length });
    function reject(order) {
      const before = read();
      assert.equal(action(order), 0);
      assert.deepEqual(read(), before);
    }
    Object.assign(city, { pop: 99999, tags: [], buildings: {}, buildQueue: [], prefect: gov.name });
    g.units = [];
    delete g.genPost[gov.name];
    fac._postBuffs = { buildSpeed: 0.4 };
    fac.corveeId = 'high';
    g.courtDecrees = [{ fid: 'shu', buffKey: 'milBuildCost', effectVal: -0.3, expiresAt: g.turn + 3 }];
    Object.assign(fac.res, { gold: costs.gold, iron: costs.iron - 1 });
    reject({ ...orders, city: 'changan' });
    reject({ ...orders, building: 'unknown' });
    reject({ ...orders, building: 'harbor' });
    reject(orders);
    city.buildings.wall = 3;
    reject(orders);
    delete city.buildings.wall;
    fac.res.iron = costs.iron;
    w.buildBld(city.id, 'wall');
    assert.deepEqual(read(), { gold: 0, iron: 0, queued: 1 });
    assert.equal(city.buildQueue[0].turnsLeft, 3);
    assert.equal(city.buildQueue[0].targetLevel, 1);
    reject(orders);
    reject({ ...orders, building: 'market' });

    city.pop = 100000;
    const slots = w.getCityStats(city.tags).slots;
    city.buildings = Object.fromEntries(Object.keys(w.eval('BLDS')).filter(id => id !== 'farm')
      .slice(0, slots).map(id => [id, 1]));
    reject({ ...orders, building: 'farm' });
    city.buildings = {};
    assert.equal(w.getPrefectBuildBuff(city.id, 'invalid').bonus, 0);
    const baseBonus = w.getPrefectBuildBuff(city.id, 'farm').bonus;
    assert.ok(baseBonus >= 0.12);
    g.genJoinSource[gov.name] = 'capture';
    g.genJoinTurn[gov.name] = g.turn;
    const defection = w.getPrefectBuildBuff(city.id, 'farm');
    near(defection.bonus, 0.02, 'new defector subtracts a flat 10 percentage points');
    assert.match(defection.label, /降将-10%/);
    g.genPost[gov.name] = w.eval('CIV_POSTS.tier3[0].name');
    near(w.getPrefectBuildBuff(city.id, 'farm').bonus, 0.01, 'dual assignment halves both modifiers');
    delete g.genPost[gov.name];

    w.Math.random = () => 0.85;
    w.processBuildQueues();
    assert.equal(city.buildQueue[0].turnsLeft, 2, 'construction acceleration is capped below an exact 0.85 roll');
    w.Math.random = () => 0.849;
    w.processBuildQueues();
    assert.equal(city.buildings.wall, 1);
    assert.equal(city.buildQueue.length, 0);

    Object.assign(fac.res, { gold: Math.floor(1400 * (1 - 0.3)), iron: 1000 });
    assert.equal(action(orders), 1);
    assert.deepEqual(read(), { gold: 0, iron: 0, queued: 1 });
    city.fac = 'wei';
    w.processBuildQueues();
    assert.equal(city.buildings.wall, 1, 'ownership change scraps the paid upgrade');
    assert.equal(city.buildQueue.length, 0);
    assert.equal(fac.res.gold, 0);
    assert.equal(fac.res.iron, 0);
    console.log('PASS AI and player construction gates, court discount, duty acceleration and capture');
  });
}

if (require.main === module) main().catch(fail);
