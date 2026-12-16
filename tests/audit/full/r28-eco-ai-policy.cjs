'use strict';

const assert = require('node:assert/strict');
const { runEconomyCase, near, setTech, fail } = require('../economy-case.cjs');

async function main() {
  await runEconomyCase((w, g) => {
    const city = g.cities.xuchang;
    const ai = g.factions.wei;
    const player = g.factions.shu;
    const action = (type, level) => w.executeClaudeActions('wei', [{ type, level }]).executed;
    setTech(w, 'wei', []);
    g.units = [];
    g.generals.wei = g.generals.wei.filter(gen => gen.role === 'ruler');
    Object.assign(ai, { taxId: 'norm', corveeId: 'low', _postBuffs: {} });
    const playerOrders = [player.taxId, player.corveeId, g.resupplyOn];
    for (const [type, level] of [['set_tax', 'unknown'], ['set_corvee', 'unknown']]) {
      assert.equal(action(type, level), 0);
      assert.deepEqual([ai.taxId, ai.corveeId], ['norm', 'low']);
    }
    assert.equal(action('set_tax', 'harsh'), 1);
    assert.equal(action('set_corvee', 'high'), 1);
    assert.deepEqual([ai.taxId, ai.corveeId], ['harsh', 'high']);
    assert.deepEqual([player.taxId, player.corveeId, g.resupplyOn], playerOrders);

    Object.assign(city, { morale: 50, pop: 100000, popQuality: 80, prefect: null, gentry: 50,
      occupied: 0, buildings: {}, buildQueue: [], billetPool: [], tags: [], garrison: 0,
      storage: 1000, base: { ...city.base, food: 1000 } });
    const ruler = g.generals.wei[0];
    const bestPolBonus = ruler.pol >= 80 ? 0.15 : ruler.pol >= 60 ? 0.05 : 0;
    w.processMorale(city);
    const expected = 50 + 0.1 + 0.3 - 4 + bestPolBonus;
    near(city.morale, expected, 'no queue means no labor penalty');
    w.processPop(city, w.processCityFood(city));
    assert.equal(city.pop, 100000 + 30 - 250);
    near(city.popQuality, 80.05, 'idle city quality');

    city.morale = 50;
    city.buildQueue = [{ id: 'farm', targetLevel: 1, turnsLeft: 3, totalTurns: 3 }];
    w.processMorale(city);
    near(city.morale, expected - 0.5, 'active labor penalty');
    w.processPop(city, w.processCityFood(city));
    near(city.popQuality, 80.02, 'active labor quality penalty');
    w.Math.random = () => 0.21;
    w.processBuildQueues();
    assert.equal(city.buildQueue[0].turnsLeft, 1, 'heavy labor supplies the accelerated tick');
    assert.equal(action('set_corvee', 'low'), 1);
    w.processBuildQueues();
    assert.equal(city.buildings.farm, 1);
    assert.equal(city.buildQueue.length, 0);
    console.log('PASS AI tax and corvee command authorization, local settlement, and queue-dependent penalties');
  });
}

if (require.main === module) main().catch(fail);
