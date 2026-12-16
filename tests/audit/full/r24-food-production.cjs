'use strict';

const assert = require('node:assert/strict');
const { runEconomyCase, tip, row, setTech, near, fail } = require('../economy-case.cjs');

async function main() {
  await runEconomyCase((w, g) => {
    const city = g.cities.chengdu;
    const officer = w.eval('GEN_MAP')['蒋琬'];
    assert.ok(officer);
    g.generals.shu.push({ ...officer, name: '蒋琬' });
    const tech = ['econ1', 'econ2', 'econ3', 'econ8'];
    setTech(w, 'shu', tech);
    const post = w.eval('CIV_POSTS.tier3.find(post => post.salary > 0).name');
    g.genPost['蒋琬'] = post;
    g.factions.shu._postBuffs = { foodProd: 0.16 };
    Object.assign(city, {
      pop: 150001, popQuality: 80, garrison: 2000, storage: 453,
      tags: [], base: { food: 500, gold: 100, wood: 30, iron: 30, horses: 10 },
      buildings: { farm: 2, irr: 2, granary: 2 }, billetPool: [{ troops: 4000 }, { troops: 1000 }],
      _grainBonus: 0.1,
    });
    const season = w.eval('SEASON_MOD[SEASONS[G.seasonIdx]]');
    function verify(multiplier, bigCity) {
      const expected = Math.floor(690 * ((city.pop * 0.8 + 5000 * multiplier) / 250000)
        * season * 1.4 * 0.5 * 1.2 * bigCity * 1.1);
      const produced = Math.floor(Math.floor(expected * 1.16) * 1.05);
      assert.equal(w.getCityProd(city).food, expected);
      assert.equal(w.getCityFoodProduction(city), produced);
      const rows = tip(w, 'showBreakdown', 'food', city.id);
      assert.match(row(rows, '屯田兵'), new RegExp('×' + multiplier + '倍'));
      assert.equal(rows.some(entry => entry.label?.includes('屯田制')), bigCity > 1);
      assert.match(row(rows, '基础产量'), /Lv2/);
      assert.match(row(rows, '水利加成'), /1\.40/);
      assert.match(row(rows, '官职/朝议'), /1\.16/);
      assert.match(row(rows, '蒋琬'), /1\.05/);
      assert.match(row(rows, '丰年大收'), /1\.10/);
      assert.equal(row(rows, '本旬产粮'), '= ' + w.fmt(produced) + ' 石');
      return produced;
    }
    verify(2, 1.1);
    setTech(w, 'shu', [...tech, 'econ11']);
    const produced = verify(3, 1.1);
    const cost = city.pop * 0.0004 + 8;
    const spoil = (city.storage + produced - cost) * w.eval('SPOIL_RATES[2]');
    const next = city.storage + produced - cost - spoil;
    const before = city.storage;
    const forecast = w.getCityFoodSettlement(city);
    near(forecast.spoilage, spoil, 'spoilage uses the post-consumption balance');
    near(forecast.storage, next, 'forecast storage');
    assert.equal(city.storage, before);
    assert.equal(w.processCityFood(city), 0);
    near(city.storage, next, 'settlement storage');
    city.pop = 150000;
    verify(3, 1);
    console.log('PASS food production stack, sequential rounding, granary settlement, 150,000 threshold');
  });
}

if (require.main === module) main().catch(fail);
