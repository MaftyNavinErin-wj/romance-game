'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r68-army-formation');
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = 'wei';
      const fac = G.factions[fid];
      const home = G.cities.xuchang;
      const target = G.cities.chengdu;
      const roster = G.generals[fid];
      const [leader, deputy, ...officers] = roster.filter(gen => gen.role !== 'ruler');
      const stock = { gold: 20000, wood: 20000, iron: 20000, horses: 20000 };
      const atCity = CITY_MAP[home.id];
      const openHex = hexNeighbors(atCity.q, atCity.r).find(point => !HEX_CITY[hkey(point.col, point.row)]);
      const squadMax = getSquadMax(fid);
      for (const city of Object.values(G.cities).filter(c => c.fac === fid && c !== home)) {
        city.recruitedThisTurn = true;
        city.billetPool = [];
      }

      const makeSquad = (genName, troops, maxTroops = troops) => ({
        genName, troops, maxTroops, type: 'heavy', morale: 80,
      });
      const makeArmy = (squads, flags = {}) =>
        Object.assign(createUnit({ fac: fid, spawnCityId: home.id, squads }), flags);
      const reset = (units = []) => {
        G.units = units;
        G.generals[fid] = roster;
        G.logs = [];
        fac._aiBudget = { military: 20000 };
        fac._aiPlan = null;
        Object.assign(fac.res, stock);
        Object.assign(home, {
          fac: fid, pop: 250000, popQuality: 80, morale: 70,
          recruitedThisTurn: false, billetPool: [], _yibingBuff: { expiresAt: G.turn + 2 },
        });
      };
      const snapshot = () => JSON.stringify({
        units: G.units, city: home, resources: fac.res, budget: fac._aiBudget, logCount: G.logs.length,
      });
      const unchanged = action => {
        const before = snapshot();
        action(fid);
        return snapshot() === before;
      };
      const spent = () => Object.fromEntries(Object.keys(stock).map(key => [key, stock[key] - fac.res[key]]));
      const progress = squad => [squad.troops, squad.maxTroops, squad._musterTarget ?? null, squad._mustered ?? null];

      // At the squad ceiling or with only 499 vacancies, the next eligible army gets the turn.
      const full = makeArmy([makeSquad(officers[0].name, 1000, squadMax)]);
      const smallGap = makeArmy([makeSquad(officers[1].name, 1000, squadMax - 499)]);
      const expandable = makeArmy([
        makeSquad(leader.name, 1000, squadMax - 1800),
        makeSquad(deputy.name, 5000, squadMax),
      ], { level: 12 });
      const reserve = makeArmy([makeSquad(officers[2].name, 1000)]);
      reset([full, smallGap, expandable, reserve]);
      const expansionGold = calcRecruitCost(fid, home.id, 1800, 1);
      fac._aiBudget.military = expansionGold - 1;
      const deniedBudget = unchanged(aiDoExpand);
      fac._aiBudget.military = expansionGold;
      fac.res.gold = expansionGold - 1;
      const deniedGold = unchanged(aiDoExpand);
      fac.res.gold = stock.gold;
      fac.res.wood = 0;
      const deniedMaterial = unchanged(aiDoExpand);
      fac.res.wood = stock.wood;
      aiDoExpand(fid);
      const expansion = {
        progress: progress(expandable.squads[0]), mobilizing: expandable.mobilizingTurns,
        level: expandable.level, ap: expandable._apRemaining,
        untouched: [full, smallGap, reserve].map(unit => progress(unit.squads[0])),
        spent: spent(), budget: fac._aiBudget.military,
        city: [home.popQuality, home.morale],
      };

      const march = makeArmy([makeSquad(leader.name, 1000)], { status: 'march' });
      const outside = makeArmy([makeSquad(deputy.name, 1000)], { hq: openHex.col, hr: openHex.row });
      const mobilizing = makeArmy([makeSquad(officers[0].name, 1000)], { mobilizingTurns: 1 });
      const mustering = makeArmy([makeSquad(officers[1].name, 1000, 5000)]);
      Object.assign(mustering.squads[0], { _musterTarget: 5000, _mustered: 1000 });
      const rejected = [march, outside, mobilizing, mustering].map(unit => {
        reset([unit]);
        return [unchanged(aiDoExpand), unchanged(aiDoAddSquad)];
      });
      reset([makeArmy([makeSquad(leader.name, 1000)])]);
      home.fac = 'shu';
      rejected.push([unchanged(aiDoExpand), unchanged(aiDoAddSquad)]);

      function addThird(population) {
        const alreadyFull = makeArmy(officers.slice(0, 3).map(gen => makeSquad(gen.name, 500)));
        const room = makeArmy([makeSquad(leader.name, 1000), makeSquad(deputy.name, 1000)]);
        reset([alreadyFull, room]);
        home.pop = population;
        const best = aiGetAvailableGens(fid).sort((a, b) => (b.com || 70) - (a.com || 70))[0].name;
        aiDoAddSquad(fid);
        const added = room.squads[2];
        const expectedGold = calcRecruitCost(fid, home.id, 5000, TROOP_TYPES[added.type].costMult || 1);
        const expectedMat = calcSlotMatCost(added.type, 5000);
        const initial = progress(added);
        const initialReady = [room.mobilizingTurns, room._apRemaining, isUnitMustering(room)];
        const costs = spent();
        const budgetDebit = 20000 - fac._aiBudget.military;
        processMobilizing();
        processMuster();
        const settled = [added.troops, isUnitMustering(room), room.mobilizingTurns, room._apRemaining > 0];
        processMuster();
        return {
          sizes: G.units.map(unit => unit.squads.length), initial, initialReady, settled,
          final: progress(added), gen: added.genName, best, costs, budgetDebit,
          expectedCosts: { wood: 0, iron: 0, horses: 0, ...expectedMat, gold: expectedGold },
        };
      }

      const addSquad = [addThird(599999), addThird(600000)];

      const cap = MAX_FIELD_UNITS_ABS;
      const stationed = Array.from({ length: cap }, (_, index) =>
        makeArmy([makeSquad(roster[index].name, 500)], { _aiRole: 'attack' }));
      reset(stationed.slice());
      const capRejection = unchanged(aiDoRecruit);
      reset(stationed.slice(0, -1));
      aiDoRecruit(fid);
      const atCap = G.units.length;

      const plannedRecruit = troops => {
        reset([makeArmy([makeSquad(leader.name, troops)], { _aiRole: 'attack' })]);
        target.garrison = 2000;
        fac._aiPlan = { targets: [{ cityId: target.id }] };
        const noChange = unchanged(aiDoRecruit);
        const gains = G.units.length > 1 ? G.units.at(-1).squads.map(progress) : [];
        return { noChange, gains };
      };
      return {
        rejected, deniedBudget, deniedGold, deniedMaterial, expansion, expansionGold,
        squadMax, addSquad, cap, capRejection, atCap, recruitment: [plannedRecruit(3000), plannedRecruit(2999)],
      };
    });

    assert.deepEqual(result.rejected, Array.from({ length: 5 }, () => [true, true]));
    assert.deepEqual([result.deniedBudget, result.deniedGold, result.deniedMaterial], [true, true, true]);
    assert.deepEqual(result.expansion, {
      progress: [2800, result.squadMax, null, null],
      mobilizing: 1, level: 10, ap: 0,
      untouched: [
        [1000, result.squadMax, null, null],
        [1000, result.squadMax - 499, null, null],
        [1000, 1000, null, null],
      ],
      spent: { gold: result.expansionGold, wood: 18, iron: 79, horses: 0 },
      budget: 0, city: [79.28, 69.136],
    });
    const [pending, immediate] = result.addSquad;
    assert.deepEqual(pending.initial, [4500, 5000, 5000, 4500]);
    assert.deepEqual(pending.initialReady, [1, 0, true]);
    assert.deepEqual(immediate.initial, [5000, 5000, null, null]);
    assert.deepEqual(immediate.initialReady, [1, 0, false]);
    for (const addition of result.addSquad) {
      assert.deepEqual(addition.sizes, [3, 3]);
      assert.equal(addition.gen, addition.best);
      assert.deepEqual(addition.costs, addition.expectedCosts);
      assert.equal(addition.budgetDebit, addition.expectedCosts.gold);
      assert.deepEqual(addition.settled, [5000, false, 0, true]);
      assert.deepEqual(addition.final, [5000, 5000, null, null]);
    }
    assert.equal(result.capRejection, true);
    assert.equal(result.atCap, result.cap);
    assert.deepEqual(result.recruitment, [
      { noChange: true, gains: [] },
      { noChange: false, gains: [[3000, 5000, 5000, 3000], [3000, 4000, 4000, 3000], [3000, 3000, null, null]] },
    ]);
    assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
    console.log('PASS AI army expansion, additional squad muster, recruitment ceilings, and exact resource debits');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
