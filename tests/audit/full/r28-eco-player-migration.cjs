'use strict';

const assert = require('node:assert/strict');
const { runEconomyCase, near, setTech, fail } = require('../economy-case.cjs');

async function main() {
  await runEconomyCase((w, g) => {
    const source = g.cities.bazhong;
    const target = g.cities.yiling;
    const cityDefs = w.eval('CITY_MAP');
    const sameRegion = g.cities.chengdu;
    g.units = [];
    const browser = w.document;
    setTech(w, 'shu', ['civ10']);
    Object.assign(source, { pop: 25000, storage: 1000, morale: 60, popQuality: 80 });
    Object.assign(target, { pop: 30000, storage: 100, morale: 60, popQuality: 80 });
    assert.equal(w.canMigrate('missing').ok, false);
    assert.equal(w.canMigrate('changan').ok, false);
    assert.match(w.canMigrate(source.id).reason, /人口已达下限/);
    source.pop = 35000;
    source._migrateCooldown = g.turn + 1;
    assert.match(w.canMigrate(source.id).reason, /冷却/);
    source._migrateCooldown = g.turn;
    assert.ok(w.getMigrateTargets(source.id).includes(sameRegion.id));
    const enemy = w.createUnit({ fac: 'wei', spawnCityId: 'changan',
      squads: [{ genName: g.generals.wei[0].name, type: 'infantry', troops: 3000, maxTroops: 3000 }] });
    const def = cityDefs[source.id];
    Object.assign(enemy, { hq: def.q, hr: def.r });
    for (const key of ['wei-shu', 'shu-wei']) g.diplo[key].status = 'enemy';
    g.units = [enemy];
    assert.match(w.canMigrate(source.id).reason, /敌军/);
    w.showMigrateDialog(source.id);
    assert.equal(browser.querySelector('#_migOk'), null);
    g.units = [];

    source.counties = [{ ...source.counties[0], type: 'clan_base', popShare: 1, loyalty: 50 }];
    target.counties = [{ ...target.counties[0], type: 'clan_base', popShare: 1, loyalty: 50 }];
    const ethos = { ...g.factions.shu.ethos };
    w.showMigrateDialog(source.id);
    const dst = browser.querySelector('#_migDst');
    assert.ok(dst);
    dst.value = target.id;
    dst.dispatchEvent(new w.Event('change'));
    const slider = browser.querySelector('#_migSlider');
    slider.value = '80';
    slider.dispatchEvent(new w.Event('input'));
    assert.match(browser.querySelector('#_migRegion').textContent, /跨地域/);
    const preview = browser.querySelector('#_migPreview').textContent;
    assert.ok(preview.includes('迁出 ' + w.fmt(10000) + '人'));
    assert.match(preview, /损耗 3,000人/);
    assert.match(preview, /到达 7,000人/);
    browser.querySelector('#_migOk').click();
    assert.equal(browser.querySelector('#_migOk'), null);
    const srcScale = 10000 / 35000 / 0.5;
    const dstScale = 7000 / 30000 / 0.3;
    assert.equal(source.pop, 25000);
    assert.equal(target.pop, 37000);
    near(source.morale, 60 - 15 * srcScale, 'source morale');
    near(source.popQuality, 80 - 10 * srcScale, 'source quality');
    assert.equal(source.storage, Math.floor(1000 * (1 - 0.2 * srcScale)));
    assert.equal(target.storage, 100);
    near(target.morale, 60 - 8 * dstScale * 0.7, 'mitigated destination morale');
    near(target.popQuality, 80 - 5 * dstScale * 0.7, 'mitigated destination quality');
    near(source.counties[0].loyalty, 50 - 8 * srcScale - 3, 'source clan');
    near(target.counties[0].loyalty, 50 - 5 * dstScale - 2, 'destination clan');
    assert.equal(source.gentry, Number(source.counties[0].loyalty.toFixed(1)));
    assert.equal(target.gentry, Number(target.counties[0].loyalty.toFixed(1)));
    assert.equal(g.factions.shu.ethos.civil, ethos.civil + 3);
    assert.equal(g.factions.shu.ethos.military, ethos.military + 1);
    assert.equal(source._migrateCooldown, g.turn + 6);
    assert.equal(w.canMigrate(sameRegion.id).ok, false, 'the whole faction has already migrated this turn');
    console.log('PASS migration preview through confirmation, technology and county/state conservation');
  });
}

if (require.main === module) main().catch(fail);
