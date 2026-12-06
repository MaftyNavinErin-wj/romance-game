'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('../../audit/full');
  try {
    page.setDefaultTimeout(15000);
    const gameUrl = page.url();
    assert.equal(await page.evaluate(() => typeof window._debug), 'undefined');
    await page.goto(gameUrl + '#debug');
    await page.reload({ waitUntil: 'domcontentloaded' });
    const alerts = [];
    page.on('dialog', async dialog => {
      if (dialog.type() === 'alert') alerts.push(dialog.message());
      console.log(`DIALOG ${dialog.type()}: ${dialog.message()}`);
      await dialog.accept(dialog.type() === 'prompt' ? '150' : undefined);
    });
    await page.locator('#titleScreen .primary').click();
    await page.locator("[onclick=\"onScenarioSelect('214')\"]:visible").click();
    await page.locator("[onclick=\"startAs('wei','214')\"]:visible").click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();

    await page.waitForFunction(() => window._debug?.ready);
    await page.locator('#_dbg_corner').click();
    const openSection = id => page.locator(`[data-sec="${id}"] .dbg-section-header`).click();
    await openSection('rs');
    const resources = () => page.evaluate(() => ({
      gold: G.factions.wei.res.gold,
      wood: G.factions.wei.res.wood,
      iron: G.factions.wei.res.iron,
      reputation: G.reputation.wei,
      cityFood: Object.values(G.cities).filter(city => city.fac === 'wei').map(city => city.storage),
    }));
    const before = await resources();
    await page.locator('#_dbg_rs_fac').selectOption('wei');
    await page.locator('#_dbg_rs_gold').fill('+123');
    await page.locator('#_dbg_rs_wood').fill('42.9');
    await page.locator('#_dbg_rs_rep').fill('142');
    await page.locator('#_dbg_rs_food').fill('-83');
    await page.locator('#_dbg_rs_apply').click();
    assert.deepEqual(await resources(), {
      gold: before.gold + 123, wood: 42, iron: before.iron, reputation: 100,
      cityFood: before.cityFood.map(food => Math.max(0, food - 83)),
    });
    await page.locator('#_dbg_rs_max').click();
    assert.equal((await resources()).gold, before.gold + 10123);
    await page.locator('#_dbg_rs_a').selectOption('wei');
    await page.locator('#_dbg_rs_b').selectOption('shu');
    await page.locator('#_dbg_rs_status').selectOption('ally');
    await page.locator('#_dbg_rs_rel').fill('92');
    await page.locator('#_dbg_rs_setrel').click();
    const diplomacy = () => page.evaluate(() => ['wei-shu', 'shu-wei'].map(key => {
      const { rel, status } = G.diplo[key];
      return [status, rel];
    }));
    assert.deepEqual(await diplomacy(), [['ally', 92], ['ally', 92]]);
    await page.locator('#_dbg_rs_warall').click();
    assert.deepEqual(await diplomacy(), [['enemy', 0], ['enemy', 0]]);
    await page.locator('#_dbg_rs_neutral').click();
    assert.deepEqual(await diplomacy(), [['neutral', 30], ['neutral', 30]]);
    await openSection('rs');

    await openSection('un');
    const ids = await page.evaluate(() => G.units.map(unit => unit.id));
    await page.locator('#_dbg_un_fac').selectOption('wei');
    const name = await page.locator('#_dbg_un_gen').inputValue();
    assert.ok(name);
    await page.locator('#_dbg_un_troops').fill('2100');
    await page.locator('#_dbg_un_type').selectOption('archer');
    await page.locator('#_dbg_un_create').click();
    const created = await page.evaluate(ids => G.units.find(unit => !ids.includes(unit.id)), ids);
    assert.equal(created.squads[0].genName, name);
    assert.equal(created.squads[0].troops, 2100);
    assert.equal(created.squads[0].type, 'archer');

    // Select the new unit and arrange damage as fixtures for the edit controls.
    await page.evaluate(id => {
      const unit = G.units.find(unit => unit.id === id);
      unit.squads[0].troops = 500;
      unit._apRemaining = 3;
      G.selUnitId = id;
    }, created.id);
    await page.locator('#_dbg_un_hp:enabled').click();
    const edited = () => page.evaluate(id => {
      const unit = G.units.find(unit => unit.id === id);
      return [unit.squads[0].troops, unit._apRemaining, unit.exp, unit.level];
    }, created.id);
    assert.deepEqual((await edited()).slice(0, 2), [1500, 3]);
    await page.locator('#_dbg_un_full').click();
    await page.locator('#_dbg_un_ap').click();
    await page.locator('#_dbg_un_exp').click();
    const [troops, ap, exp, level] = await edited();
    assert.deepEqual([troops, ap], [2100, 0]);
    assert.ok(exp > created.exp || level > created.level);
    await page.locator('#_dbg_un_tp').click();
    assert.equal(await page.evaluate(() => _debug.teleportMode.unitId), created.id);
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => _debug.teleportMode), null);
    await page.evaluate(id => { G.selUnitId = id; }, created.id);
    await page.locator('#_dbg_un_del:enabled').click();
    assert.equal(await page.evaluate(id => G.units.some(unit => unit.id === id), created.id), false);

    await page.locator('#_dbg_un_del:disabled').waitFor();
    const sides = await page.evaluate(() => ['wei', 'shu'].map(fid => G.units.find(unit => unit.fac === fid).id));
    await page.locator('#_dbg_fb_atk').selectOption(sides[0]);
    await page.locator('#_dbg_fb_def').selectOption(sides[1]);
    await page.locator('#_dbg_fb_kind').selectOption('siege');
    assert.ok(await page.locator('#_dbg_fb_city').inputValue());
    await page.locator('#_dbg_fb_kind').selectOption('camp');
    await page.locator('#_dbg_fb_mode').selectOption('raid');
    await page.locator('#_dbg_fb_kind').selectOption('ambush');
    assert.equal(await page.locator('#_dbg_fb_mode').isVisible(), false);
    await page.locator('#_dbg_fb_terrain').selectOption('forest');
    await page.evaluate(() => {
      const resolveFire = resolveFireAttack;
      resolveFireAttack = (attackers, defenders, terrain) => {
        window.debugFire = { attacker: attackers[0].id, defender: defenders[0].id, terrain };
        return resolveFire(attackers, defenders, terrain);
      };
    });
    await page.locator('#_dbg_fb_fire').check();
    await page.locator('#_dbg_fb_go').click();
    await page.locator('#battleModal:visible').waitFor();
    assert.match(await page.locator('#battleModal').innerText(), /强制伏击|伏击/);
    assert.deepEqual(await page.evaluate(() => window.debugFire),
      { attacker: sides[0], defender: sides[1], terrain: 'forest' });
    await page.locator('#battleModal [onclick="closeBattleModal()"]').click();
    if (await page.locator('#prisonerModal:visible').count()) {
      await page.locator('#prisonerModal').getByRole('button', { name: /释放/ }).click();
    }
    await openSection('un');

    await openSection('ev');
    await page.locator('#_dbg_ev_id').selectOption('supply_crisis');
    await page.locator('#_dbg_ev_fac').selectOption('wei');
    await page.locator('#_dbg_ev_diag').click();
    const diagnostic = page.locator('#_dbg_ev_diag_box');
    assert.match(await diagnostic.innerText(), /0\/100 全失败/);
    await page.locator('#_dbg_ev_fire').click();
    assert.match(await diagnostic.innerText(), /刚才那次触发失败/);
    const affected = await page.evaluate(() => {
      const unit = G.units.find(unit => unit.fac === 'wei' && getUnitTroops(unit) > 0);
      unit._noSupplyTurns = 1;
      window.initialDebugRandom = Math.random;
      return unit.id;
    });
    await page.locator('#_dbg_ev_diag').click();
    assert.match(await diagnostic.innerText(), /100\/100 必中/);
    await page.locator('#_dbg_ev_luck').check();
    await page.locator('#_dbg_ev_fire').click();
    await page.locator('#eventModalBody [onclick="resolveEventChoice(0)"]').click();
    assert.equal(await page.evaluate(id => G.units.find(unit => unit.id === id)._extraRations, affected), 2);
    assert.equal(await page.evaluate(() => Math.random === window.initialDebugRandom), true);
    await openSection('ev');

    await openSection('sv');
    const slot = action => page.locator(`#_dbg_panel [data-sv="${action}"][data-n="1"]`);
    const savedGold = (await resources()).gold;
    await slot('save').click();
    assert.match(await page.locator('#_dbg_sv_label_1').innerText(), /第\d+旬/);
    await page.evaluate(() => { G.factions.wei.res.gold = 1; });
    await slot('load').click();
    assert.equal((await resources()).gold, savedGold);
    await slot('del').click();
    assert.equal(await page.locator('#_dbg_sv_label_1').innerText(), '(空)');
    await openSection('sv');

    await openSection('tt');
    await page.locator('#_dbg_tt_n').fill('0');
    await page.locator('#_dbg_tt_go').click();
    assert.match(await page.locator('#_dbg_toast').innerText(), /无效数字/);
    const turn = await page.evaluate(() => G.turn);
    await page.locator('#_dbg_panel [data-ff="1"]').click();
    await page.waitForFunction(() => document.getElementById('_dbg_tt_status').textContent === '已完成 +1 旬');
    assert.deepEqual(await page.evaluate(() => [G.turn, _fastForward, _debug.fastForwardActive]), [turn + 1, false, false]);
    console.log('PASS debug panel resource/diplomacy, personnel, forced ambush, event diagnostic/trigger and fast-forward');

    await page.locator('#_dbg_corner').click();
    await page.locator("[onclick=\"switchTab('stats')\"]").click();
    const requested = await page.evaluate(() => {
      // Speed up the stock stress-test entry for this targeted browser audit.
      const advance = fastForwardTurns;
      fastForwardTurns = async n => {
        window.auditRequested = n;
        await advance(1);
      };
      const audit = runIntegrityAudit;
      runIntegrityAudit = () => { window.debugAudit = audit(); };
      return G.turn;
    });
    await page.getByRole('button', { name: '🔍 压测360旬' }).click();
    await page.waitForFunction(() => !!window.debugAudit);
    assert.deepEqual(await page.evaluate(() => [G.turn, window.auditRequested]), [requested + 1, 360]);

    const clean = await page.evaluate(() => window.debugAudit);
    assert.deepEqual(clean.errors, []);
    assert.equal(clean.pass, true);
    assert.match(clean.report, /总计: 9\/9 通过/);
    assert.match(alerts.at(-1), /9\/9 检查组全部通过/);

    const county = await page.evaluate(() => {
      const city = Object.values(G.cities).find(city => city.counties?.length);
      const record = city.counties[0];
      const originalLoyalty = record.loyalty;
      record.loyalty = NaN;
      try {
        runIntegrityAudit();
        return window.debugAudit;
      } finally {
        record.loyalty = originalLoyalty;
      }
    });
    assert.equal(county.pass, false);
    assert.deepEqual(county.errors.map(error => error.group), ['属县']);
    assert.match(county.report, /❌ 属县: 1个异常/);
    assert.match(alerts.at(-1), /❌ 属县: 1个/);
    const findings = await page.evaluate(() => {
      G.factions.wei.res.gold = -1;
      G.cities.ye.pop = NaN;
      G.factions.wei.ethos.strategy = 101;
      const general = G.generals.wei.find(gen => '曹操' !== gen.name && G.genLoyalty[gen.name] !== undefined);
      G.loyaltyAccum[general.name] = G.genLoyalty[general.name] + 10;
      const unit = G.units.find(unit => unit.fac === 'wei');
      unit.status = 'bad-audit-fixture';
      unit.squads.forEach(squad => { squad.troops = 1; });
      G.cities.ye.fac = 'bad-audit-fixture';
      delete G.cities.luoyang;
      G.cities.xuchang.prefect = '不存在的太守';
      runIntegrityAudit();
      return window.debugAudit;
    });
    assert.equal(findings.pass, false);
    assert.ok(findings.errors.some(error => error.group === '结构' && error.msg === '城市数=54 (预期55)'));
    for (const group of ['资源', '兵力', '忠诚同步', '城市fac', '死将残留', '部队结构', '价值观']) {
      assert.ok(findings.errors.some(error => error.group === group), group);
      assert.match(findings.report, new RegExp(`❌ ${group}:`));
    }
    console.log('PASS integrity audit entry and independent fault groups');
  } finally {
    await browser.close();
  }
}

module.exports = { run };

if (require.main === module) {
  run().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
