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
    setTech(w, 'wei', ['civ3', 'civ4']);
    Object.assign(city, { pop: 100000, garrison: 0, popQuality: 80, occupied: 0,
      buildings: { school: 2 }, buildQueue: [], prefect: prefect.name });
    g.units = [];
    faction.taxId = 'norm';
    faction.corveeId = 'low';
    for (const [morale, restore, band] of [[39, 0.27, /停滞/],
      [40, 0.32, /正常/], [60, 0.34, /加速/]]) {
      city.morale = morale;
      city.popQuality = 80;
      const rows = tip(w, 'showBreakdown', 'quality', city.id);
      assert.match(row(rows, '民心门槛'), band);
      assert.match(row(rows, '学堂Lv2'), /\+0\.15/);
      assert.match(row(rows, '兴学育才'), /\+0\.10/);
      assert.match(row(rows, '仁厚'), /\+0\.02/);
      assert.equal(row(rows, '净恢复/旬'), '+' + restore.toFixed(2));
      w.processPop(city);
      near(city.popQuality, 80 + restore, 'restoration');
    }

    const def = w.eval('CITY_MAP.xuchang');
    city.morale = 60;
    city.popQuality = 80;
    city.occupied = 1;
    faction.corveeId = 'high';
    city.buildQueue = [{ id: 'school', targetLevel: 3, turnsLeft: 1 }];
    const army = w.createUnit({ fac: 'shu', spawnCityId: city.id,
      squads: [{ genName: g.generals.shu[0].name, type: 'infantry', troops: 100, maxTroops: 100 }] });
    Object.assign(army, { hq: def.q, hr: def.r });
    g.units = [army];
    const rows = tip(w, 'showBreakdown', 'quality', city.id);
    assert.match(row(rows, '占领中'), /停止恢复/);
    assert.match(row(rows, '附近敌军'), /停止恢复/);
    assert.match(row(rows, '徭役'), /-0\.08/);
    assert.equal(row(rows, '净恢复/旬'), '-0.06');
    const oldPop = city.pop;
    w.processPop(city);
    near(city.popQuality, 79.94, 'occupation/war reset precedes the temperament and corvee effects');
    assert.equal(city.pop, oldPop + Math.floor(oldPop * 0.000306) - Math.floor(oldPop * 0.002));
    city.popQuality = 20;
    w.processPop(city);
    assert.equal(city.popQuality, 20);
    console.log('PASS quality thresholds, school and technology, hostile occupation and lower cap');
  }, 'wei');
}

if (require.main === module) main().catch(fail);
