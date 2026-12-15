'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r68-special-cap');
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = 'wu';
      const city = G.cities.jianye;
      const fac = G.factions[fid];
      const elite = TROOP_TYPES.danyang;
      const recruits = ['孙权', '甘宁', '陆逊'];
      const deployed = ['吕蒙', '黄盖', '周泰'];
      const stock = { gold: 20000, iron: 20000, wood: 20000, horses: 20000 };
      const roster = G.generals[fid];
      const ownedCities = Object.values(G.cities).filter(c => c.fac === fid);
      const countElite = () => G.units.filter(unit => unit.fac === fid)
        .flatMap(unit => unit.squads).filter(squad => squad.type === 'danyang').length;

      function formation(existing, count) {
        const commanders = deployed.slice(0, existing);
        const expectedCommanders = recruits.slice(0, count);
        const capacity = [5000, 4000, 3000].slice(0, count);
        G.generals[fid] = roster.filter(gen => [...expectedCommanders, ...commanders].includes(gen.name));
        for (const owned of ownedCities) {
          owned.recruitedThisTurn = owned !== city;
          owned.billetPool = [];
        }
        Object.assign(city, { pop: 250000, popQuality: 80, morale: 70 });
        Object.assign(fac.res, stock);
        fac._aiBudget = { military: stock.gold };
        fac._aiPlan = null;
        G.units = [createUnit({
          fac: fid,
          spawnCityId: city.id,
          squads: commanders.map(genName =>
            ({ genName, type: 'danyang', troops: 3000, maxTroops: 3000, morale: 80 })),
        })];
        const countBefore = countElite();
        const available = aiGetAvailableGens(fid).map(gen => gen.name);
        aiDoRecruit(fid);
        const raised = G.units.length === 2 ? G.units[1] : null;
        const squads = raised?.squads ?? [];
        const troops = capacity.reduce((sum, value) => sum + value, 0);
        const gold = calcRecruitCost(fid, city.id, troops, existing < elite.maxSquads ? elite.costMult : 1);
        const materials = mergeMatCosts(...squads.map(squad => calcSlotMatCost(squad.type, squad.maxTroops)));
        const debits = Object.fromEntries(Object.keys(stock).map(key => [key, stock[key] - fac.res[key]]));
        return {
          countBefore, countAfter: countElite(), available, recruited: city.recruitedThisTurn, expectedCommanders,
          commanders: squads.map(squad => squad.genName),
          types: squads.map(squad => squad.type),
          capacity: squads.map(squad => squad.maxTroops), expectedCapacity: capacity,
          debits,
          expectedDebits: { iron: 0, wood: 0, horses: 0, ...materials, gold },
          budgetDebit: stock.gold - fac._aiBudget.military,
        };
      }

      return {
        limit: elite.maxSquads,
        withRoom: [formation(elite.maxSquads - 1, 2), formation(elite.maxSquads - 1, 3)],
        atLimit: formation(elite.maxSquads, 3),
      };
    });

    for (const formation of result.withRoom) {
      assert.equal(formation.countBefore, result.limit - 1);
      assert.equal(formation.countAfter, result.limit, 'formation with one available elite slot');
      assert.equal(formation.types.filter(type => type === 'danyang').length, 1);
    }
    assert.equal(result.atLimit.countBefore, result.limit);
    assert.equal(result.atLimit.countAfter, result.limit, 'formation with no available elite slots');
    assert.equal(result.atLimit.types.includes('danyang'), false);
    for (const formation of [...result.withRoom, result.atLimit]) {
      assert.deepEqual([...formation.available].sort(), [...formation.expectedCommanders].sort());
      assert.deepEqual([...formation.commanders].sort(), [...formation.expectedCommanders].sort());
      assert.equal(formation.commanders[0], '孙权');
      assert.deepEqual(formation.capacity, formation.expectedCapacity);
      assert.equal(formation.recruited, true);
      assert.deepEqual(formation.debits, formation.expectedDebits);
      assert.equal(formation.budgetDebit, formation.debits.gold);
    }
    assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
    console.log('PASS AI recruitment respects the remaining elite squad quota and charges for its selected formation');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
