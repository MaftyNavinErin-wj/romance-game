'use strict';

const assert = require('node:assert/strict');
const { runEconomyCase, tip, row, setTech, fail } = require('../economy-case.cjs');

async function main() {
  await runEconomyCase((w, g) => {
    const faction = g.factions.shu;
    const city = g.cities.chengdu;
    const ownCities = Object.values(g.cities).filter(c => c.fac === 'shu');
    const officer = '费祎';
    const data = w.eval('GEN_MAP')[officer];
    assert.ok(data);
    if (!w.hasFacGen('shu', officer)) g.generals.shu.push({ ...data, name: officer });
    g.genPost[officer] = w.eval('CIV_POSTS.tier3[0].name');
    setTech(w, 'shu', ['econ9']);
    Object.assign(city, { pop: 255000, popQuality: 100, tags: ['产铁', '产木', '产马'],
      buildings: { stable: 3 }, base: { food: 1000, gold: 100, wood: 200, iron: 100, horses: 120 } });
    const tagStats = w.getCityStats(city.tags);
    const { wood, iron, horses } = w.getCityProd(city);
    assert.equal(wood, Math.floor(200 * 1.02 * tagStats.woodM));
    assert.equal(iron, Math.floor(100 * 1.02 * tagStats.ironM * 0.9 * 1.2));
    assert.equal(horses, Math.floor(120 * 1.02 * tagStats.horseM * 2.2));
    assert.match(row(tip(w, 'showBreakdown', 'wood', city.id), '地形修正'), /产木/);
    assert.match(row(tip(w, 'showBreakdown', 'iron', city.id), '地形修正'), /产铁城/);
    const raw = Object.fromEntries(['wood', 'iron', 'horses'].map(resource =>
      [resource, ownCities.reduce((sum, c) => sum + w.getCityProd(c)[resource], 0)]));
    const production = { wood: Math.floor(raw.wood * 1.05), iron: Math.floor(raw.iron * 1.05), horses: raw.horses };
    for (const [resource, label] of [['wood', '木产'], ['iron', '铁产'], ['horses', '马产']]) {
      const rows = tip(w, 'showFacBreakdown', resource, 'shu');
      assert.equal(row(rows, '全势力' + label), '+' + w.fmt(production[resource]) + '/旬');
      assert.equal(rows.some(entry => entry.label?.includes('费祎')), resource !== 'horses');
    }
    assert.match(row(tip(w, 'showFacBreakdown', 'gold', 'shu'), '费祎·折冲'), /铁木\+5%/);
    Object.assign(faction.res, { wood: 99998, iron: 0, horses: 99998 });
    w.processFacEconomy();
    assert.equal(faction.res.wood, 99999);
    assert.equal(faction.res.iron, production.iron);
    assert.equal(faction.res.horses, 99999);
    delete g.genPost[officer];
    const unbuffed = tip(w, 'showFacBreakdown', 'iron', 'shu');
    assert.equal(row(unbuffed, '全势力铁产'), '+' + w.fmt(raw.iron) + '/旬');
    assert.ok(!unbuffed.some(entry => entry.label?.includes('费祎')));
    console.log('PASS material-specific city factors, Fei Yi forecast and execution, 99,999 stock limit');
  });
}

if (require.main === module) main().catch(fail);
