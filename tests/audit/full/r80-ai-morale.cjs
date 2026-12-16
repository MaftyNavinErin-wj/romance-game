'use strict';
const assert = require('node:assert/strict');
const { start214ShuDirect } = require('../../visual_common');

async function run(launch) {
  const { browser, page } = await launch('r80-ai-morale');
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = 'wu', city = G.cities.jianye, fac = G.factions[fid], elite = 'danyang';
      const roster = ['甘宁', '陆逊', '吕蒙', '周泰', '凌统', '蒋钦']
        .map(name => G.generals[fid].find(g => g.name === name));
      if (roster.some(g => !g)) throw Error('214 Wu roster changed');
      const allC = { cavalry: 'C', light: 'C', archer: 'C', heavy: 'C' };
      const balance = { gold: 20000, food: 40000, iron: 20000, wood: 20000, horses: 20000 };
      function army(gen, type, troops, maxTroops = troops) {
        const unit = createUnit({ fac: fid, spawnCityId: city.id,
          squads: [{ genName: gen.name, type, troops, maxTroops, morale: 80 }] });
        unit._aiRole = 'attack';
        return unit;
      }
      function reset(gens = roster, morale = 50) {
        G.units = [];
        G.generals[fid] = gens;
        fac._aiPlan = { targets: [] };
        fac._salaryDebtTurns = 0;
        fac._aiBudget = { military: balance.gold };
        Object.assign(fac.res, balance);
        for (const c of Object.values(G.cities)) {
          c.billetPool = [];
          if (c.fac === fid) c.recruitedThisTurn = c !== city;
        }
        Object.assign(city, { pop: 100000, popQuality: 80, morale });
        for (const gen of roster) setRetainers(gen.name, 0);
      }
      function snapshot() {
        return {
          resources: Object.fromEntries(Object.keys(balance).map(key => [key, fac.res[key]])),
          militaryBudget: fac._aiBudget.military,
          pop: city.pop, quality: city.popQuality, morale: city.morale,
          recruited: city.recruitedThisTurn,
          active: G.units.flatMap(u => u.squads.map(s => ({ ...s, setup: u.mobilizingTurns, ap: u._apRemaining }))),
          billet: getBilletCities(fid).flatMap(id => G.cities[id].billetPool.map(entry => ({ ...entry }))),
          retainers: getRetainers(roster[0].name),
        };
      }
      function attempt(action) {
        const before = snapshot();
        action(fid);
        return { before, after: snapshot() };
      }
      function delta(order) {
        return Object.fromEntries(Object.entries(order.before.resources)
          .map(([key, value]) => [key, value - order.after.resources[key]]));
      }
      function expansion(morale, missingIron = false) {
        reset(roster, morale);
        const unit = army(roster[0], elite, 3000, 3500);
        G.units = [unit];
        const gold = calcRecruitCost(fid, city.id, 2000, TROOP_TYPES[elite].costMult);
        fac.res.gold = gold;
        fac.res.iron = calcSlotMatCost(elite, 2000).iron - Number(missingIron);
        const order = attempt(aiDoExpand);
        return { ...order, spent: delta(order) };
      }
      function addition(morale, missingIron = false) {
        const gens = roster.slice(0, 2).map(g => ({ ...g, apt: { ...allC, light: 'S' } }));
        reset(gens, morale);
        G.units = [army(gens[0], elite, 3000)];
        const gold = calcRecruitCost(fid, city.id, 5000, TROOP_TYPES[elite].costMult);
        fac.res.gold = gold;
        fac.res.iron = calcSlotMatCost(elite, 5000).iron - Number(missingIron);
        const order = attempt(aiDoAddSquad);
        return { ...order, spent: delta(order) };
      }
      function moraleRecruit(morale) {
        reset([roster[0]], morale);
        const order = attempt(aiDoRecruit);
        return { ...order, spent: delta(order) };
      }
      return {
        morale: {
          expand: [expansion(0), expansion(1), expansion(0, true)],
          add: [addition(0), addition(1), addition(0, true)],
          recruit: [moraleRecruit(0), moraleRecruit(1)],
        },
      };
    });
    for (const order of [result.morale.expand[2], result.morale.add[2]]) assert.deepEqual(order.after, order.before);
    for (const order of [...result.morale.expand.slice(0, 2), ...result.morale.add.slice(0, 2)]) {
      assert.ok(order.spent.gold > 0);
      assert.equal(order.after.resources.gold, 0);
      assert.equal(order.after.resources.iron, 0);
      assert.equal(order.spent.food, 0);
      assert.equal(order.before.militaryBudget - order.after.militaryBudget, order.spent.gold);
    }
    for (const orders of Object.values(result.morale)) {
      for (const order of orders.slice(0,2)) {
        assert.ok(order.spent.gold > 0);
        assert.equal(order.after.morale, 0);
      }
    }
  } finally {
    await browser.close();
  }
}
module.exports = { run };
