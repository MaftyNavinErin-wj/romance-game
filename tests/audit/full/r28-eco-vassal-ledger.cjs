'use strict';

const assert = require('node:assert/strict');
const { runEconomyCase, tip, row, setTech, fail } = require('../economy-case.cjs');

async function main() {
  await runEconomyCase((w, g) => {
    const subject = g.factions.shu;
    const patron = g.factions.wei;
    const subjectCities = Object.values(g.cities).filter(c => c.fac === 'shu');
    const patronCities = Object.values(g.cities).filter(c => c.fac === 'wei').sort((a, b) => b.pop - a.pop);
    const capital = patronCities[0];
    const first = subjectCities[0];
    const second = subjectCities[1];
    const tariffs = { gold: 0.18, food: 0.12 };
    g.units = [];
    g.genPost = {};
    g._tradeAgreements = [];
    for (const relation of Object.values(g.diplo)) {
      if (relation.status === 'vassal') Object.assign(relation, { status: 'neutral', suzerain: null });
    }
    for (const fid of ['shu', 'wei']) {
      g.factions[fid].taxId = 'norm';
      g.factions[fid]._postBuffs = {};
      setTech(w, fid, []);
    }
    for (const c of [...subjectCities, ...patronCities]) {
      Object.assign(c, { prefect: null, storage: 0, garrison: 0, gentry: 50,
        buildings: {}, billetPool: [], base: { ...c.base, gold: 0 } });
    }
    for (const c of subjectCities) c.garrison = w.garrisonCap(c);
    const office = w.eval('CIV_POSTS.tier3[0].name');
    for (const gen of g.generals.shu.slice(0, 5)) g.genPost[gen.name] = office;
    Object.assign(first, { storage: 3, pop: 100000, popQuality: 100, tags: [] });
    first.base.gold = 150;
    second.storage = 197;
    capital.storage = 200;
    for (const key of ['shu-wei', 'wei-shu']) {
      Object.assign(g.diplo[key], { status: 'vassal', suzerain: 'wei', rel: 30 });
    }
    const taxable = w.getCityProd(first).gold
      - Math.floor(w.getCityProd(first).gold * w.calcCityCorruption(first, subjectCities.length));
    const requested = Math.floor(taxable * tariffs.gold);
    const expectedTariff = 7;
    const garrisonWages = Math.floor(subjectCities.reduce((sum, c) => sum + c.garrison, 0) * 0.001);
    const overhead = garrisonWages + w.calcPostSalary('shu');
    subject.res.gold = overhead - taxable + expectedTariff;
    assert.ok(subject.res.gold >= 0);
    assert.ok(requested > expectedTariff);
    patron.res.gold = 50;
    const forecast = w.getGoldTributeForecast();
    assert.equal(forecast.paid.shu, expectedTariff);
    assert.equal(forecast.received.wei, expectedTariff);
    assert.equal(row(tip(w, 'showFacBreakdown', 'gold', 'shu'), '附庸纳贡'), '-7/旬');
    assert.equal(row(tip(w, 'showFacBreakdown', 'gold', 'wei'), '贡金收入'), '+7/旬');
    w.processFacEconomy();
    assert.equal(subject.res.gold, 0);
    assert.equal(patron.res.gold, 57);
    assert.equal(first.storage, 0);
    assert.equal(second.storage, 176);
    assert.equal(capital.storage, 224);
    assert.equal([...subjectCities, ...patronCities].reduce((sum, c) => sum + c.storage, 0), 400);
    assert.equal(g.diplo['shu-wei'].rel, 30.2);
    console.log('PASS cash-limited tribute matches both forecasts and actual transfer, grain conserved');
  });
}

if (require.main === module) main().catch(fail);
