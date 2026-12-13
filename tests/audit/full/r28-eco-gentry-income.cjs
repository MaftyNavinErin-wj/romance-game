'use strict';

const assert = require('node:assert/strict');
const { runEconomyCase, near, setTech, fail } = require('../economy-case.cjs');

async function main() {
  await runEconomyCase((w, g) => {
    const city = Object.values(g.cities).find(c => c.counties?.some(w.isMagnateCounty));
    assert.ok(city);
    const magnate = city.counties.find(w.isMagnateCounty);
    const other = city.counties.find(c => !w.isMagnateCounty(c));
    const high = w.getGentryLevel(80);
    const low = w.getGentryLevel(10);
    const legacy = w.getGentryLevel(70);
    setTech(w, city.fac, []);
    Object.assign(city, { pop: 250000, popQuality: 100, tags: [], prefect: null,
      buildings: {}, gentry: 70, base: { ...city.base, gold: 200 } });
    const stock = () => [w.getGentryGoldMult(city), w.getGentryRecruitMult(city.id),
      w.getGentryMoraleMod(city.id), w.getGentryDefMult(city.id)];
    // Legacy state without county records retains the support level used by the stored city.
    city.counties = undefined;
    assert.deepEqual(stock(), [legacy.goldMult, legacy.recruitMult, legacy.moraleMod, legacy.defMult]);
    assert.equal(w.getCityProd(city).gold, Math.floor(200 * legacy.goldMult));

    city.counties = [{ ...magnate, loyalty: 80, popShare: 0.25 }, { ...other, loyalty: 10, popShare: 0.75 }];
    const expected = [
      high.goldMult * 1.5 * 0.25 + low.goldMult * 0.75,
      high.recruitMult / 1.5 * 0.25 + low.recruitMult * 0.75,
      high.moraleMod * 0.25 + low.moraleMod * 0.75,
      high.defMult * 0.25 + low.defMult * 0.75,
    ];
    stock().forEach((actual, i) => near(actual, expected[i], 'weighted county effect ' + i));
    assert.equal(w.getCityProd(city).gold, Math.floor(200 * expected[0]));
    city.counties.forEach(c => { c.popShare = 0; });
    assert.deepEqual(stock(), [1, 1, 0, 1]);
    assert.equal(w.getCityProd(city).gold, 200);
    assert.equal(w.getGentryRecruitMult('missing'), 1);
    assert.equal(w.getGentryMoraleMod('missing'), 0);
    assert.equal(w.getGentryDefMult('missing'), 1);
    console.log('PASS legacy county fallback, magnate weighting, zero weights and city gold');
  });
}

if (require.main === module) main().catch(fail);
