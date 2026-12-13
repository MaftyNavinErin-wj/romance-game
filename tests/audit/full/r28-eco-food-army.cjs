'use strict';

const assert = require('node:assert/strict');
const { runEconomyCase, tip, row, setTech, near, fail } = require('../economy-case.cjs');

async function main() {
  await runEconomyCase((w, g) => {
    const city = g.cities.chengdu;
    const other = g.cities.jingzhou;
    setTech(w, 'shu', []);
    g.factions.shu._postBuffs = { foodCost: -0.2 };
    for (const c of Object.values(g.cities).filter(c => c.fac === 'shu')) {
      Object.assign(c, { pop: 100000, popQuality: 100, garrison: 0, storage: 60,
        tags: [], buildings: { granary: 1 }, billetPool: [],
        base: { food: 0, gold: 0, wood: 0, iron: 0, horses: 0 } });
    }
    city.storage = 100;
    other.storage = 500;
    other.base.food = 250;
    const generals = g.generals.shu.slice(0, 4);
    const army = (index, troops, location) => w.createUnit({ fac: 'shu', spawnCityId: location,
      squads: [{ genName: generals[index].name, type: 'infantry', troops, maxTroops: troops, morale: 70 }] });
    const first = army(0, 6000, city.id);
    const second = army(1, 6000, city.id);
    const empty = army(2, 0, city.id);
    empty.squads[0].troops = 0;
    const unsupplied = army(3, 1000, city.id);
    Object.assign(unsupplied, { hq: -99, hr: -99 });
    g.units = [first, second, empty, unsupplied];
    g.units.push({ fac: 'rebel', hq: -99, hr: -99, squads: [] });
    w.processSupplyStatus();
    assert.equal(w.isUnitSupplied(first), true);
    assert.equal(w.isUnitSupplied(unsupplied), false);
    const cities = Object.values(g.cities).filter(c => c.fac === 'shu');
    const initial = cities.reduce((sum, c) => sum + c.storage, 0);
    const forecast = w.getFactionFoodForecast('shu');
    near(forecast.armyFood, 58.2, 'armies can jointly debit only the post-spoilage city stock');
    near(forecast.forecast.get(city.id).consumption, 40 + 58.2, 'military and civilian consumption');
    near(forecast.net, forecast.production - forecast.cityFood - forecast.spoilage - forecast.armyFood,
      'conservation identity');
    assert.equal(city.storage, 100, 'rendered forecast is read-only');
    const rows = tip(w, 'showFacBreakdown', 'food', 'shu');
    assert.equal(row(rows, '净变化'), w.fmtSigned(forecast.net) + '/旬');
    assert.equal(row(rows, '野战军粮'), '-' + w.fmt(forecast.armyFood) + '/旬');
    const storages = tip(w, 'showFacBreakdown', 'storage', 'shu');
    assert.equal(row(storages, '全势力存粮'), w.fmt(initial) + ' 石');
    assert.match(row(storages, other.name), /∞/);
    assert.match(row(storages, city.name), /旬/);
    for (const c of cities) w.processCityFood(c);
    const dead = w.processUnitFood();
    assert.equal(dead.size, 0);
    assert.equal(first._noSupplyTurns, 0);
    assert.equal(second._noSupplyTurns, 1);
    assert.equal(unsupplied._noSupplyTurns, 1);
    for (const c of cities) near(c.storage, forecast.forecast.get(c.id).stock, c.id);
    near(cities.reduce((sum, c) => sum + c.storage, 0) - initial, forecast.net, 'stock change');
    console.log('PASS local grain forecast in army allocation order, spoilage, stock exhaustion and isolation');
  });
}

if (require.main === module) main().catch(fail);
