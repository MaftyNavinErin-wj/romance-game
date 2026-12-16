'use strict';

const assert = require('node:assert/strict');
const { runEconomyCase, setTech, fail } = require('../economy-case.cjs');

async function main() {
  await runEconomyCase((w, g) => {
    const city = g.cities.chengdu;
    const defs = w.eval('BLDS');
    const treasury = g.factions.shu.res;
    const cityOrder = building => w.buildBld(city.id, building);
    const aiOrder = (location, building) => w.executeClaudeActions('shu', [
      { type: 'build', city: location, building },
    ]).executed;
    const ledger = () => ({ treasury: { ...treasury }, queue: JSON.stringify(city.buildQueue) });
    const project = id => ({ id, targetLevel: 1, turnsLeft: defs[id].levels[0].t, totalTurns: defs[id].levels[0].t });
    const reject = (order, building, label) => {
      const before = ledger();
      order(building);
      assert.deepEqual(ledger(), before, label);
    };

    const inland = Object.values(g.cities).find(c => c.fac === 'shu' && !w._canBuildTradePost(c.id));
    assert.ok(inland);
    const inlandQueue = JSON.stringify(inland.buildQueue);
    Object.assign(treasury, { gold: 10000, wood: 10000, iron: 10000, horses: 10000 });
    const beforeRestricted = ledger();
    w.buildBld(inland.id, 'tradepost');
    assert.equal(JSON.stringify(inland.buildQueue), inlandQueue);
    assert.deepEqual(ledger(), beforeRestricted);

    Object.assign(city, { buildings: { wall: 1 }, buildQueue: [], prefect: null });
    const orderWall = () => aiOrder(city.id, 'wall');
    const costs = defs.wall.levels[1].c;
    for (const [threshold, queue] of [[250000, ['farm', 'market']], [500000, ['farm', 'market', 'granary']]]) {
      for (const order of [cityOrder, orderWall]) {
        city.pop = threshold - 1;
        city.buildQueue = queue.map(project);
        Object.assign(treasury, costs);
        reject(order, 'wall', `${threshold - 1} people cannot accept another project`);
        city.pop++;
        const before = ledger().treasury;
        order('wall');
        assert.deepEqual(Array.from(city.buildQueue, item => item.id), [...queue, 'wall']);
        for (const [res, beforeValue] of Object.entries(before)) {
          assert.equal(treasury[res], beforeValue - (costs[res] || 0), `construction charge for ${res}`);
        }
      }
    }

    city.buildQueue = [];
    Object.assign(treasury, costs, { iron: costs.iron - 1 });
    reject(orderWall, 'wall', 'AI material shortage leaves every resource untouched');
    treasury.iron++;
    assert.equal(orderWall(), 1);
    assert.equal(treasury.iron, 0);
    assert.equal(treasury.gold, 0);
    const duration = defs.wall.levels[1].t;
    assert.equal(city.buildQueue[0].turnsLeft, duration);
    for (let tick = 0; tick < duration; tick++) w.processBuildQueues();
    assert.equal(city.buildings.wall, 2);
    assert.equal(city.buildQueue.length, 0);
  });

  await runEconomyCase((w, g) => {
    const city = g.cities.xuchang;
    const faction = g.factions.wei;
    const defs = w.eval('BLDS');
    const allowedSlotCount = w.getCityStats(city.tags).slots;
    const candidates = Object.keys(defs).filter(id => id !== 'irr' && id !== 'farm');
    assert.ok(allowedSlotCount <= candidates.length + 1);
    setTech(w, 'wei', []);
    g.units = [];
    for (const other of Object.values(g.cities).filter(c => c.fac === 'wei' && c !== city)) {
      Object.assign(other, { pop: 90000, storage: 0, garrison: 0, billetPool: [],
        buildings: {}, base: { ...other.base, food: 0 },
        buildQueue: [{ id: 'farm', targetLevel: 1, turnsLeft: 4, totalTurns: 4 }] });
    }
    const mostlyFull = Object.fromEntries(candidates.slice(0, allowedSlotCount - 2).map(id => [id, 3]));
    Object.assign(city, { pop: 150000, storage: 0, garrison: 0, billetPool: [],
      base: { ...city.base, food: 5000 }, buildings: { ...mostlyFull, farm: 3 }, buildQueue: [] });
    const costs = defs.irr.levels[0].c;
    const fund = ironOrWood => {
      Object.assign(faction.res, { gold: 0, wood: 0, iron: 0, horses: 0 }, costs, ironOrWood);
      faction._aiBudget = { build: costs.gold };
    };
    const material = Object.keys(costs).find(res => res !== 'gold');
    assert.ok(material);
    fund({ gold: 0, [material]: costs[material] - 1 });
    const before = { ...faction.res };
    w.aiDoBuild('wei');
    assert.deepEqual({ ...faction.res }, before);
    assert.equal(city.buildQueue.length, 0);
    fund({});
    w.aiDoBuild('wei');
    assert.deepEqual(Array.from(city.buildQueue, item => item.id), ['irr']);
    assert.equal(faction._aiBudget.build, 0);
    for (const resource of Object.keys(costs)) assert.equal(faction.res[resource], 0);
    const food = w.getCityProd(city).food;
    for (let tick = 0; tick < defs.irr.levels[0].t; tick++) w.processBuildQueues();
    assert.equal(city.buildings.irr, 1);
    assert.ok(Math.abs(w.getCityProd(city).food - food * 1.2) < 1.2, 'irrigation raises local grain production by 20%, before flooring');
  });
  console.log('PASS economy construction restrictions, two population thresholds, material debit and irrigation completion');
}

if (require.main === module) main().catch(fail);
