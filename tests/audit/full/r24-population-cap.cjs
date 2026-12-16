'use strict';

const assert = require('node:assert/strict');
const { runEconomyCase, tip, row, setTech, fail } = require('../economy-case.cjs');

async function main() {
  await runEconomyCase((w, g) => {
    const city = g.cities.chengdu;
    const faction = g.factions.shu;
    setTech(w, 'shu', ['civ9']);
    g.units = [];
    Object.assign(city, { pop: 298000, popQuality: 100, morale: 71, tags: [],
      storage: 10000, garrison: 0, buildings: {}, billetPool: [], occupied: 0 });
    faction.taxId = 'none';
    const growth = Math.floor((Math.floor(298000 * 0.00034) + Math.floor(298000 * 0.0008)) * 1.4);
    let rows = tip(w, 'showPopBreakdown', city.id);
    assert.match(row(rows, '赋税'), /^\+238/);
    assert.match(row(rows, '太平盛世'), /×1\.40/);
    assert.equal(row(rows, '净变化/旬'), '+' + growth);
    assert.ok(rows.some(entry => entry.text.includes('满人口预估 5 旬')));
    assert.equal(row(rows, '效用人口'), w.fmt(298000) + '（决定资源产出）');
    w.processPop(city);
    assert.equal(city.pop, 298000 + growth);

    city.pop = 500000;
    city.morale = 70;
    assert.equal(w.getCityCap(city), 300000);
    assert.equal(w.getCityProductionPopulation(city), 300000);
    rows = tip(w, 'showPopBreakdown', city.id);
    assert.match(row(rows, '产粮上限'), /超出部分不参与生产/);
    assert.equal(row(rows, '效用人口'), w.fmt(300000) + '（决定资源产出）');
    assert.ok(!rows.some(entry => entry.text.includes('满人口预估')));
    assert.ok(!rows.some(entry => entry.label?.includes('太平盛世')));
    w.processPop(city);
    assert.equal(city.pop, 500570, 'production saturation still permits population growth');

    city.pop = 25100;
    city.garrison = 0;
    city.storage = 0;
    city.base = { ...city.base, food: 0 };
    faction.taxId = 'harsh';
    rows = tip(w, 'showPopBreakdown', city.id);
    assert.match(row(rows, '饥荒损耗'), /100%人口挨饿/);
    assert.match(row(rows, '赋税'), /^-63/);
    assert.equal(row(rows, '人口下限'), '+1,210/旬');
    assert.equal(row(rows, '净变化/旬'), '-100');
    const deficit = w.processCityFood(city);
    assert.equal(deficit, 1);
    w.processPop(city, deficit);
    assert.equal(city.pop, 25000);
    rows = tip(w, 'showPopBreakdown', city.id);
    assert.equal(row(rows, '净变化/旬'), '+0');
    w.processPop(city, w.processCityFood(city));
    assert.equal(city.pop, 25000);
    console.log('PASS population technology threshold, production cap, famine and population floor');
  });
}

if (require.main === module) main().catch(fail);
