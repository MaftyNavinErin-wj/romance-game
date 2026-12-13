'use strict';

const assert = require('node:assert/strict');
const { runEconomyCase, tip, row, setTech, near, fail } = require('../economy-case.cjs');

async function main() {
  await runEconomyCase((w, g) => {
    setTech(w, 'shu', []);
    g.factions.shu._postBuffs = {};
    const city = g.cities.chengdu;
    Object.assign(city, { pop: 100000, popQuality: 100, tags: [], garrison: 5000, buildings: {},
      billetPool: [], base: { food: 0, gold: 0, wood: 0, iron: 0, horses: 0 } });
    for (const [stock, turns, morale, color] of [
      [0, 0, '-1.5', '#c03030'], [539, 539 / 60, '-1.5', '#c03030'],
      [540, 9, '-0.5', '#8a6a10'], [1080, 18, '-0.5', '#8a6a10'],
    ]) {
      city.storage = stock;
      near(w.getCityFoodTurns(city), turns, 'runway');
      assert.equal(w.getCityFoodColor(city), color);
      const rows = tip(w, 'showBreakdown', 'storage', city.id);
      assert.equal(row(rows, '可撑旬数'), turns.toFixed(1) + '旬');
      assert.equal(row(rows, '净变化/旬'), '-60');
      assert.match(row(rows, '民心影响'), new RegExp('^' + morale));
      const cost = tip(w, 'showBreakdown', 'cost', city.id);
      assert.match(row(cost, '民用消耗'), /= 40\/旬/);
      assert.match(row(cost, '驻军消耗'), /= 20\/旬/);
      assert.equal(row(cost, '总消耗'), '= 60/旬');
    }
    city.base.food = 2000;
    city.storage = 0;
    assert.equal(w.getCityFoodTurns(city), Infinity);
    const rows = tip(w, 'showBreakdown', 'storage', city.id);
    assert.match(row(rows, '可撑旬数'), /∞/);
    assert.match(row(rows, '民心影响'), /^\+0\.3/);
    console.log('PASS grain runway thresholds, city consumption and morale bands');
  });
}

if (require.main === module) main().catch(fail);
