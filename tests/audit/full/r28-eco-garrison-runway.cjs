'use strict';

const assert = require('node:assert/strict');
const { runEconomyCase, near, setTech, fail } = require('../economy-case.cjs');

async function main() {
  await runEconomyCase((w, g) => {
    const city = g.cities.hanzhong;
    const faction = g.factions.shu;
    setTech(w, 'shu', []);
    faction._postBuffs = {};
    Object.assign(city, { pop: 100000, popQuality: 80, buildings: {}, billetPool: [],
      tags: ['雄关'], base: { ...city.base, food: 0 } });
    function reset(soldiers, morale, runway) {
      city.garrison = soldiers;
      city.morale = morale;
      city.storage = (40 + soldiers * 0.004) * runway;
    }
    for (const [size, cap, increment] of [['small', 2100, 150], ['medium', 1500, 100], ['large', 1300, 80]]) {
      city.size = size;
      assert.equal(w.garrisonCap(city), cap);
      reset(100, 40, 3.999);
      w.processGarrisonRecovery(city);
      assert.equal(city.garrison, 100, 'three plus turns cannot refill');
      reset(100, 39.999, 4);
      w.processGarrisonRecovery(city);
      assert.equal(city.garrison, 100, 'morale just below 40 cannot refill');
      reset(100, 40, 4);
      near(w.getCityFoodTurns(city), 4, 'exact runway');
      w.processGarrisonRecovery(city);
      assert.equal(city.garrison, 100 + increment);
      reset(cap - 1, 40, 4);
      w.processGarrisonRecovery(city);
      assert.equal(city.garrison, cap);
      w.processGarrisonRecovery(city);
      assert.equal(city.garrison, cap);
    }
    reset(0, 100, 4);
    city.fac = 'rebel';
    const state = [city.storage, city.pop, city.popQuality, city.morale, city.garrison];
    w.processCityFood(city);
    w.processPop(city, 1);
    w.processMorale(city);
    w.processGarrisonRecovery(city);
    assert.deepEqual([city.storage, city.pop, city.popQuality, city.morale, city.garrison], state);
    console.log('PASS city guard caps and recovery, exact 4-turn and 40-morale gates, rebel freeze');
  });
}

if (require.main === module) main().catch(fail);
