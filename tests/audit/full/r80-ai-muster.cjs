'use strict';
const assert = require('node:assert/strict');
const { start214ShuDirect } = require('../../visual_common');

async function run(launch) {
  const { browser, page } = await launch('r80-ai-muster');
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
      function redeploy(occupied, withRetainers = true) {
        reset();
        // Produce a valid split billet via AI debt disbanding while the elite unit is on duty.
        const source = army(roster[0], elite, 5000);
        source.level = 10;
        if (withRetainers) setRetainers(roster[0].name, 600, elite);
        G.units = [source, army(roster[1], 'light', 6000)];
        fac.res.gold = 0;
        fac._salaryDebtTurns = 3;
        aiDoDisband(fid);
        if (G.units.includes(source)) throw Error('AI debt billet did not run');

        // The trained squad is in reserve while the army fills the on-duty places.
        G.units = roster.slice(1, occupied + 1).map(g => army(g, elite, 6000));
        fac.res.gold = balance.gold;
        city.recruitedThisTurn = true;
        const order = attempt(aiDoRecruit);
        return { ...order, spent: delta(order) };
      }
      function fresh(denial) {
        const gens = roster.slice(0, 3).map(g => ({ ...g, apt: allC }));
        reset(gens);
        // One specialty place remains, and all three generals favor that type.
        G.units = roster.slice(3, 5).map(g => army(g, elite, 6000));
        const target = 12000;
        const gold = calcRecruitCost(fid, city.id, target, TROOP_TYPES[elite].costMult);
        if (denial === 'base-gold') fac.res.gold = calcRecruitCost(fid, city.id, target) - 1;
        if (denial === 'elite-gold') fac.res.gold = gold - 1;
        if (denial === 'iron') fac.res.iron = 0;
        const order = attempt(aiDoRecruit);
        const newSquads = order.after.active.slice(order.before.active.length);
        const expected = { gold, food: 0, iron: 0, wood: 0, horses: 0 };
        for (const { type, maxTroops } of newSquads) {
          for (const [key, amount] of Object.entries(calcSlotMatCost(type, maxTroops))) expected[key] += amount;
        }
        return { ...order, expected, spent: delta(order), newSquads };
      }
      function fallback(bound) {
        reset();
        const hold = roster.slice(1,4).map(g => army(g,elite,1000));
        const enemy = army(roster[4],'light',6000);
        enemy.fac='wei';
        enemy.squads[0].genName='张辽';
        Object.assign(hold[0], {_aiRole:'defend',_aiTarget:city.id});
        G.diplo['wei-wu'].status=G.diplo['wu-wei'].status='enemy';
        const garrison = createUnit({fac:'wei',spawnCityId:'xuchang',squads:[
          {genName:'曹仁',troops:2000,maxTroops:2000,type:'light',morale:80}]});
        G.units = [...hold, enemy, garrison];
        fac._aiPlan.targets = [{cityId:'xuchang'},{cityId:'jianye'}];
        const entry = (type, level, genName=null) => ({
          type, level, genName, troops:1000, maxTroops:1000, readyTurn:G.turn, billetTurn:G.turn,
        });
        city.billetPool = [entry(elite,10,roster[0].name),
          entry('archer',1,bound ? roster[4].name : null), entry('light',3,bound ? roster[0].name : null),
          {...entry('light',4), readyTurn:G.turn+1}];
        const order = attempt(aiDoRecruit);
        return [order.after.active.at(-1).type, order.after.billet.map(e=>e.type)];
      }
      const freshCases = {
        accepted: fresh(), baseGold: fresh('base-gold'), eliteGold: fresh('elite-gold'), iron: fresh('iron'),
      };

      return { redeploy: { room: redeploy(2), full: redeploy(3), generic: redeploy(2, false) },
        freshCases, fallback:[fallback(true),fallback(false)] };
    });
    const isElite = squad => squad.type === 'danyang';
    const { room, full, generic } = result.redeploy;
    assert.deepEqual(room.before.billet.map(s => [s.genName ?? null, s.troops, s.type]), [
      ['甘宁', 600, 'danyang'], [null, 4400, 'danyang'],
    ]);
    assert.deepEqual(room.spent, { gold: 0, food: 0, iron: 0, wood: 0, horses: 0 });
    assert.equal(room.after.retainers, 600);
    assert.deepEqual(room.after.billet, []);
    assert.equal(room.after.active.filter(isElite).length, 3);
    assert.deepEqual(room.after.active.slice(-1).map(s => [s.genName, s.troops, s.setup]), [['甘宁', 5000, 2]]);

    assert.deepEqual(generic.before.billet.map(s => [s.genName ?? null, s.troops, s.type]), [[null, 5000, 'danyang']]);
    assert.deepEqual(generic.after.billet, []);
    assert.equal(generic.after.active.filter(isElite).length, 3);
    assert.equal(generic.after.retainers, 0);

    const { accepted, baseGold, eliteGold, iron } = result.freshCases;
    for (const order of [baseGold, eliteGold, iron]) assert.deepEqual(order.after, order.before);
    assert.equal(accepted.after.active.filter(isElite).length, 3);
    assert.deepEqual(accepted.newSquads.map(s => s.maxTroops), [5000, 4000, 3000]);
    assert.deepEqual(accepted.newSquads.map(s => [s.troops, s.setup, s.ap]), Array(3).fill([2500, 1, 0]));
    assert.deepEqual(accepted.spent, accepted.expected);
    assert.equal(accepted.before.militaryBudget - accepted.after.militaryBudget, accepted.spent.gold);
    assert.equal(accepted.after.recruited, true);

    assert.deepEqual(full.after, full.before);
    for (const order of result.fallback) assert.deepEqual(order, ['light',['danyang','archer','light']]);
  } finally {
    await browser.close();
  }
}
module.exports = { run };
