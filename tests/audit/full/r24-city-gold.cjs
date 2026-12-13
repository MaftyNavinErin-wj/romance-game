'use strict';

const assert = require('node:assert/strict');
const { runEconomyCase, tip, row, setTech, near, fail } = require('../economy-case.cjs');

async function main() {
  await runEconomyCase((w, g) => {
    const city = Object.values(g.cities).find(c => c.fac === 'wei' && c.tags.includes('港口'));
    assert.ok(city);
    const tags = w.eval('GEN_TAGS');
    const prefect = g.generals.wei.find(gen => gen.role !== 'ruler' && tags[gen.name]?.origin === 'gentry'
      && !!w.getGenFaction(gen.name, 'wei') && gen.pol > 50);
    assert.ok(prefect);
    const defs = w.eval('CITY_MAP');
    const rival = Object.values(g.cities).find(c => c.fac !== 'wei');
    const post = w.eval('CIV_POSTS.tier3[0].name');
    const cityCount = Object.values(g.cities).filter(c => c.fac === 'wei').length;
    assert.ok(cityCount > w.eval('CORRUPT_FREE_CITIES'));
    const { q, r } = defs[rival.id];
    const deployed = w.createUnit({ fac: 'wei', spawnCityId: city.id,
      squads: [{ genName: prefect.name, type: 'infantry', troops: 500, maxTroops: 500 }] });
    Object.assign(deployed, { hq: q, hr: r });
    g.units = [deployed];
    delete g.genPost[prefect.name];
    setTech(w, 'wei', ['econ4', 'econ5', 'pol4']);
    g.factions.wei.taxId = 'low';
    g.factions.wei._postBuffs = { goldProd: 0.2 };
    Object.assign(city, { pop: 180000, popQuality: 80, gentry: 10, garrison: 5000,
      prefect: prefect.name, buildings: { market: 1, harbor: 1, tradepost: 3 } });
    g.genFactionMod = Object.fromEntries(g.generals.wei.map(gen => [gen.name, -15]));
    const expected = (multiplier, duty = 0.5) => Math.floor((city.base.gold + 40) * 0.576
      * w.getCityStats(city.tags).goldM * 1.3 * 1.35 * (1 + prefect.pol / 500 * duty)
      * w.getGentryGoldMult(city) * multiplier * 1.12 * 1.05);
    const loss = () => Math.floor(w.getCityProd(city).gold * w.calcCityCorruption(city, cityCount));
    let rows = tip(w, 'showBreakdown', 'gold', city.id);
    assert.equal(w.getCityProd(city).gold, expected(0.85));
    assert.match(row(rows, '港口加成'), /×1\.30/);
    assert.match(row(rows, '商港加成'), /×1\.35/);
    assert.match(row(rows, '赋税系数'), /×0\.75/);
    assert.match(row(rows, '明镜高悬'), /×1\.05/);
    assert.match(row(rows, '太守政治'), /×/);
    assert.match(row(rows, '太守消极'), /×0\.85/);
    assert.match(row(rows, '腐败'), new RegExp('^-' + w.fmt(loss())));
    assert.match(row(rows, '本城城防军饷'), /^-5/);
    assert.match(row(rows, '豪族修正'), /已含在金产中/);

    Object.assign(deployed, { hq: defs[city.id].q, hr: defs[city.id].r });
    assert.equal(w.isPrefectDutyReduced(city), false);
    g.genPost[prefect.name] = post;
    assert.equal(w.isPrefectDutyReduced(city), true, 'a concurrent civil office reduces city duty');
    delete g.genPost[prefect.name];
    g.factions.wei.taxId = 'harsh';
    g.genFactionMod = Object.fromEntries(g.generals.wei.map(gen => [gen.name, 15]));
    city.gentry = 90;
    rows = tip(w, 'showBreakdown', 'gold', city.id);
    assert.equal(w.getCityProd(city).gold, expected(1.10, 1));
    assert.match(row(rows, '赋税系数'), /×1\.60/);
    assert.match(row(rows, '太守尽心'), /×1\.10/);
    city.prefect = null;
    rows = tip(w, 'showBreakdown', 'gold', city.id);
    assert.equal(row(rows, '无太守'), '±0%');
    const base = Math.min(w.eval('CORRUPT_CAP'),
      (cityCount - w.eval('CORRUPT_FREE_CITIES')) * w.eval('CORRUPT_PER_CITY'));
    near(w.calcCityCorruption(city, cityCount), base - w._getCorruptGentryMod(90), 'gentry suppression');
    console.log('PASS city gold with port, technology, prefect duty, faction extremes and corruption');
  }, 'wei');
}

if (require.main === module) main().catch(fail);
