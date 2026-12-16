'use strict';

const assert = require('node:assert/strict');
const { runEconomyCase, tip, row, setTech, fail } = require('../economy-case.cjs');

async function main() {
  await runEconomyCase((w, g) => {
    const faction = g.factions.wu;
    const city = g.cities.jianye;
    const officer = '张昭';
    assert.ok(w.hasFacGen('wu', officer));
    const ownCities = Object.values(g.cities).filter(c => c.fac === 'wu');
    city.prefect = g.generals.wu.find(gen => gen.role !== 'ruler').name;
    const post = w.eval('CIV_POSTS.tier3.find(item => item.salary > 0)');
    for (const gen of g.generals.wu) delete g.genPost[gen.name];
    g.genPost[officer] = post.name;
    faction._postBuffs = { goldProd: 0.12, upkeep: -0.1 };
    faction.taxId = 'heavy';
    faction.res.gold = 3000;
    setTech(w, 'wu', ['econ4', 'pol4', 'mil13']);
    g.units = [w.createUnit({ fac: 'wu', spawnCityId: city.id,
      squads: [{ genName: g.generals.wu[0].name, type: 'infantry', troops: 4210, maxTroops: 4210, morale: 70 }] })];
    city.billetPool = [{ troops: 2100, readyTurn: g.turn }, { troops: 2100, readyTurn: g.turn + 1 }];
    g._tradeAgreements = [{ factions: ['wu', 'shu'], since: g.turn }];
    for (const key of ['shu-wu', 'wu-shu']) Object.assign(g.diplo[key], { rel: 60, status: 'ally' });
    const gross = ownCities.reduce((sum, c) => sum + w.getCityProd(c).gold, 0);
    const corruption = ownCities.reduce((sum, c) =>
      sum + Math.floor(w.getCityProd(c).gold * w.calcCityCorruption(c, ownCities.length)), 0);
    const tax = Math.floor((gross - corruption) * 1.35);
    const afterBonuses = Math.floor(tax * 1.15);
    const cityWages = Math.floor(ownCities.reduce((sum, c) => sum + c.garrison, 0) * 0.001);
    const fieldWages = Math.floor(4210 * w.getUnitSalaryRate(g.units[0]) * 0.85);
    const billetWages = Math.floor(2100 * 0.008 * 0.20);
    const trade = w.calcTradeAgrIncome('wu');
    assert.ok(trade > 0);
    const net = afterBonuses + trade - cityWages - post.salary - fieldWages - billetWages;
    const rows = tip(w, 'showFacBreakdown', 'gold', 'wu');
    assert.match(row(rows, '税后收入'), new RegExp('^\\+' + w.fmt(tax) + '/旬'));
    assert.equal(row(rows, '加成后金产'), '+' + w.fmt(afterBonuses) + '/旬');
    assert.match(row(rows, '野战军饷'), new RegExp('^-' + w.fmt(fieldWages) + '/旬'));
    assert.match(row(rows, '屯田军饷'), new RegExp('^-' + w.fmt(billetWages) + '/旬'));
    assert.equal(row(rows, '官职俸禄'), '-' + w.fmt(post.salary) + '/旬');
    assert.equal(row(rows, '通商收入'), '+' + w.fmt(trade) + '/旬');
    assert.match(row(rows, '科技金产'), /\+6%/);
    assert.match(row(rows, '精简军制'), /-5%/);
    assert.match(row(rows, '官职维护费'), /-10%/);
    assert.match(row(rows, '张昭·柱石'), /\+3%/);
    assert.equal(row(rows, '净金产'), w.fmtSigned(net) + '/旬');
    w.processFacEconomy();
    assert.equal(faction.res.gold, 3000 + net + fieldWages + billetWages);
    w.processUnitSalary();
    assert.equal(faction.res.gold, 3000 + net);
    assert.equal(faction._salaryDebt, 0);
    console.log('PASS faction gold forecast agrees with settled tax, courtier, trade and all wage ledgers');
  }, 'wu');
}

if (require.main === module) main().catch(fail);
