'use strict';

const assert = require('node:assert/strict');
const { runEconomyCase, tip, row, setTech, near, fail } = require('../economy-case.cjs');

async function main() {
  await runEconomyCase((w, g) => {
    const city = g.cities.xuchang;
    const faction = g.factions.wei;
    const prefect = { ...w.eval('GEN_MAP')['鲁肃'], name: '鲁肃' };
    g.generals.wu = g.generals.wu.filter(gen => gen.name !== prefect.name);
    g.generals.wei.push(prefect);
    assert.ok(w.hasFacGen('wei', '王朗'));
    const post = w.eval('CIV_POSTS.tier3.find(item => item.salary > 0).name');
    setTech(w, 'wei', ['civ1', 'civ2']);
    g.genPost['王朗'] = post;
    g.genPost[prefect.name] = post;
    faction._postBuffs = { morale: 0.18 };
    faction.taxId = 'heavy';
    faction.corveeId = 'high';
    Object.assign(city, {
      pop: 100000, popQuality: 80, garrison: 1000, base: { ...city.base, food: 0 },
      storage: 400, occupied: 2, prefect: prefect.name, morale: 50, gentry: 10,
      buildings: {}, billetPool: [], buildQueue: [{ id: 'farm', turnsLeft: 2, targetLevel: 1 }],
      _lastRecruitTurn: g.turn, _lastRecruitPenalty: 1.25,
    });
    g.units = [];
    const expected = 0.1 - 0.5 - 1.5 + prefect.pol / 800 + 0.18 - 0.6
      + 0.3 + 0.15 + 0.5 - 1.5 - 0.25;
    let rows = tip(w, 'showBreakdown', 'morale', city.id);
    assert.match(row(rows, '太守（'), /\+\d+\.\d+\/旬/);
    assert.ok(rows.some(entry => entry.text.includes('任事减半')));
    assert.match(row(rows, '豪族（抗拒'), /-0\.6/);
    assert.match(row(rows, '徭役（重徭·太守减半'), /-0\.25/);
    assert.match(row(rows, '本旬征兵'), /-1\.25/);
    assert.match(row(rows, '王朗'), /\+0\.15/);
    assert.match(row(rows, '仁厚'), /\+0\.50/);
    assert.equal(row(rows, '净变化/旬'), expected.toFixed(2));
    w.processMorale(city);
    near(city.morale, 50 + expected, 'stacked morale');
    city.morale = 0.01;
    w.processMorale(city);
    assert.equal(city.morale, 0);

    delete g.genPost[prefect.name];
    city.prefect = null;
    city.occupied = 0;
    city.storage = 10000;
    city.base.food = 2000;
    city.buildQueue = [];
    faction.corveeId = 'low';
    faction.taxId = 'none';
    for (const [gentry, label, bonus] of [[85, '拥戴', .3], [65, '支持', .1],
      [45, '中立', 0], [25, '不满', -.3]]) {
      city.morale = 70;
      city.gentry = gentry;
      rows = tip(w, 'showBreakdown', 'morale', city.id);
      assert.match(row(rows, '豪族（' + label), new RegExp(Math.abs(bonus).toFixed(1)));
      w.processMorale(city);
      near(city.morale, 70 + 0.1 + 0.3 + 0.8 + 0.15 + 0.18 + 0.3 + 0.15 + bonus, label);
    }
    console.log('PASS field duty penalty, court and courtier morale, corvee, gentry bands and zero floor');
  });
}

if (require.main === module) main().catch(fail);
