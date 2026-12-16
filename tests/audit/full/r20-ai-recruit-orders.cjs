'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r20-ai-recruit-orders');
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = 'wei';
      const city = G.cities.xuchang;
      const fac = G.factions[fid];
      const gen = G.generals[fid].find(g => g.role !== 'ruler').name;
      const res = fac.res;
      const initialRes = { gold: 20000, wood: 20000, iron: 20000, horses: 20000 };
      const initialPop = 100000;
      const army = (name = gen, type = 'light') => createUnit({ fac: fid, spawnCityId: city.id,
        squads: [{ genName: name, type, troops: 500, maxTroops: 500, morale: 75 }] });
      const initial = { pop: initialPop, recruitedThisTurn: false, prefect: null };
      city.popQuality = 80;
      const startingTech = fac._tech;
      const act = more => _execOneAction(fid, { type: 'recruit', city: city.id, general: gen,
        troop_type: 'piliche', troops: 500, ...more });
      const cases = [
        ['foreign city', { city: 'chengdu' }],
        ['missing city', { city: 'missing' }],
        ['already recruited', {}, () => { city.recruitedThisTurn = true; }],
        ['army cap', {}, () => { G.units = Array.from({ length: MAX_FIELD_UNITS_ABS }, (_, i) => army('reserve' + i)); }],
        ['unknown general', { general: 'missing' }],
        ['deployed general', {}, () => { G.units.push(army()); }],
        ['prefect', {}, () => { city.prefect = gen; }],
        ['researching general', {}, () => { fac._tech = { ...startingTech, current: { genName: gen } }; }],
        ['invalid troop type', { troop_type: 'constructor' }],
        ['invalid quantity', { troops: 500.5 }],
        ['insufficient population', {}, () => { city.pop = 4990; }],
        ['insufficient gold', {}, () => { res.gold = 0; }],
        ['insufficient wood', {}, () => { res.wood = 0; }],
        ['wrong elite home', { troop_type: 'wudu' }],
        ['elite cap', {}, () => { G.units = Array.from({ length: 3 }, (_, i) => army('reserve' + i, 'piliche')); }],
      ];
      const reset = () => {
        Object.assign(city, initial);
        Object.assign(res, initialRes);
        G.units = [];
        fac._tech = startingTech;
      };
      const snap = () => JSON.stringify({ res, city, units: G.units, logs: G.logs.length });
      const violations = cases.flatMap(([label, fields, prepare]) => {
        reset();
        prepare?.();
        const before = snap();
        return act(fields) !== false || snap() !== before ? [label] : [];
      });
      reset();
      const cost = calcRecruitCost(fid, city.id, 500, 1.7);
      const payment = { gold: cost, iron: 30, wood: 127 };
      const accepted = act();
      const unit = G.units[0];
      return { violations, accepted, payment,
        spent: Object.fromEntries(Object.entries(initialRes).map(([key, value]) => [key, value - res[key]])),
        pop: city.pop, recruited: city.recruitedThisTurn, unit: unit && {
          change: [unit.level, unit.mobilizingTurns, unit._apRemaining],
          people: [unit.squads[0].genName === gen, unit.squads[0].type, getUnitTroops(unit), unit.squads[0].maxTroops],
        } };
    });
    assert.deepEqual(result.violations, []);
    assert.equal(result.accepted, true);
    assert.deepEqual(result.spent, { ...result.payment, horses: 0 });
    assert.equal(result.pop, 99500);
    assert.equal(result.recruited, true);
    assert.deepEqual(result.unit, { change: [10, 3, 0], people: [true, 'piliche', 500, 500] });
    console.log('PASS AI recruit dispatch enforces eligibility, elite caps and exact resource debits');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });