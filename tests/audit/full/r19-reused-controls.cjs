'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r19-reused-battle-controls');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const confirm = page.locator('#battleConfirmModal');
  const report = page.locator('#battleModal');
  const title = confirm.locator('#bcLocation');
  const fight = confirm.locator('#bcBtnFight');
  const withdraw = confirm.locator('#bcBtnRetreat');
  const close = report.locator('[onclick="closeBattleModal()"]');
  const fire = confirm.locator('#bcFireCheck');
  const state = () => page.evaluate(() => window.auditR19.snapshot());
  try {
    page.setDefaultTimeout(6000);
    const { playerId } = await setup(page, 'ambush-fire');
    await page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${playerId}',"]`).click();
    await page.locator(`button[onclick="setAmbush('${playerId}')"]`).click();
    const fixture = await page.evaluate(() => {
      const { player, enemy } = window.battleAudit;
      const fort = G.cities.shangyong;
      const target = G.cities.jianye;
      const point = city => {
        const p = CITY_MAP[city.id];
        return { col: p.q, row: p.r };
      };
      const fields = position => hexNeighbors(position.col, position.row).filter(p =>
        !HEX_CITY[hkey(p.col, p.row)] && !isWaterHex(p.col, p.row) &&
        getHexMoveCost(p.col, p.row, 'light') < 999);
      const spawn = (fac, name, troops, position, status, type = 'heavy') => Object.assign(createUnit({
        fac, spawnCityId: fac === 'wei' ? 'liangzhou' : fac === 'shu' ? 'chengdu' : 'jianye',
        squads: [{ genName: name, type, troops, maxTroops: troops, morale: 80 }],
      }), { hq: position.col, hr: position.row, status, mobilizingTurns: 0, _apRemaining: 0 });
      const nearChangAn = fields(point(G.cities.changan));
      const [campPos, campFront] = nearChangAn.map(p => [p, fields(p)[0]]).find(([, other]) => other);
      const [campRaider, campGuard] = [
        spawn('wei', '徐晃', 11000, campFront, 'halt'),
        spawn('shu', '黄忠', 500, campPos, 'camp'),
      ];
      const fortPos = point(fort);
      const siegePos = fields(fortPos).find(p => {
        const path = [p];
        while (path.length < 4) {
          const last = path.at(-1);
          const next = fields(last).find(n => hexDist(n.col, n.row, fortPos.col, fortPos.row) > path.length);
          if (!next) break;
          path.push(next);
        }
        return path.length === 4;
      });
      const besieger = spawn('wei', '夏侯惇', 100, siegePos, 'siege', 'light');
      besieger.siegeTarget = fort.id;
      besieger._siegeTurnCount = 4;
      const guard = spawn('shu', '魏延', 10000, fortPos, 'garrison', 'siege');
      const targetPos = point(target);
      const siegeAttacker = spawn('wei', '曹仁', 14000, fields(targetPos)[0], 'siege', 'siege');
      siegeAttacker.siegeTarget = target.id;
      const siegeDefender = spawn('wu', '潘璋', 100, targetPos, 'garrison');
      target.garrison = 150;
      target.siegeDecay = 1;
      G.diplo['wei-wu'].status = G.diplo['wu-wei'].status = 'enemy';
      G.units = [player, enemy, campRaider, campGuard, besieger, guard, siegeAttacker, siegeDefender];
      Object.assign(G.factions.wei.res, { gold: 20000, wood: 20000 });
      Math.random = () => 0.01;
      const audit = window.auditR19 = { awarded: [], retreats: [] };
      const award = applyBattleExp;
      applyBattleExp = (r) => {
        audit.awarded.push([r.type, r.atkNames]);
        return award(r);
      };
      const retreat = doRetreat;
      doRetreat = (units, chasers, result) => {
        const response = retreat(units, chasers, result);
        if (units.includes(besieger)) audit.retreats.push({
          result, distance: hexDist(besieger.hq, besieger.hr, fortPos.col, fortPos.row),
          chaser: [guard.hq, guard.hr],
        });
        return response;
      };
      const shortReport = r => r && {
        type: r.type, attacker: r.atkNames, ambushHit: r.ambushHit,
        fire: r.fireResult?.success ?? null, won: r.atkWins,
      };
      audit.snapshot = () => ({
        res: [G.factions.wei.res.gold, G.factions.wei.res.wood],
        city: target.fac, fort: fort.fac,
        pending: _pendingBattleConfirms.length, report: shortReport(_currentBattleReport),
        current: _currentBattleConfirm?.nodeLabel ?? null, reports: _battleReports.map(shortReport),
        troops: [player, enemy, campRaider, campGuard, besieger, guard, siegeAttacker, siegeDefender].map(getUnitTroops),
        distance: hexDist(besieger.hq, besieger.hr, fortPos.col, fortPos.row),
        besieger: { status: besieger.status, retreated: !!besieger._retreatedThisTurn,
          temporary: Object.hasOwn(besieger, '_wasSiegeBeforeRetreat') || Object.hasOwn(besieger, '_lastSiegeTarget') },
        guard: [guard.hq, guard.hr, guard.status, guard.movePath],
        pursuits: audit.retreats, awards: audit.awarded,
      });
      checkAmbushTriggers();
      _showNextBattleConfirm();
      const camp = aiInitiateBattle(campRaider, campGuard);
      const sortie = aiInitiateBattle(guard);
      const siege = aiInitiateBattle(siegeAttacker, siegeDefender);
      return { camp, sortie, siege, fortPos, siegePos, cost: getFireCost('wei') };
    });
    assert.deepEqual([fixture.camp, fixture.sortie, fixture.siege], [true, true, true]);
    assert.equal((await state()).pending, 3);
    await title.getByText(/伏击战/).waitFor();
    await fire.check();
    const before = await state();
    await fight.dblclick();
    await title.getByText(/营寨/).waitFor({ timeout: 25000 });
    const burning = await state();
    assert.deepEqual(burning.res, [before.res[0] - fixture.cost.gold, before.res[1] - fixture.cost.wood]);
    assert.equal(burning.reports.length, 1);
    assert.equal(burning.reports[0].type, 'ambush');
    assert.equal(burning.reports[0].ambushHit, true);
    assert.equal(burning.reports[0].fire, true);
    assert.equal(await fire.isChecked(), false);
    assert.match(await fight.innerText(), /强攻/);
    await fight.dblclick();

    await title.getByText(/遭遇战/).waitFor({ timeout: 25000 });
    assert.equal(await fire.count(), 0);
    assert.equal(await fight.innerText(), '⚔ 迎战');
    assert.equal(await withdraw.isEnabled(), true);
    const beforeRetreat = await state();
    assert.equal(beforeRetreat.reports.length, 2);
    assert.equal(beforeRetreat.reports[1].type, 'camp');
    assert.equal(beforeRetreat.reports[1].fire, null);
    assert.deepEqual(beforeRetreat.res, burning.res);
    await withdraw.dblclick();
    await title.getByText(/攻城战/).waitFor({ timeout: 25000 });
    const retreated = await state();
    assert.deepEqual(retreated.reports, beforeRetreat.reports);
    assert.deepEqual(retreated.besieger, { status: 'halt', retreated: true, temporary: false });
    assert.equal(retreated.pursuits.length, 1);
    assert.ok(retreated.pursuits[0].distance < 4);
    assert.deepEqual(retreated.pursuits[0].chaser, [fixture.siegePos.col, fixture.siegePos.row]);
    assert.equal(retreated.distance, 4);
    assert.deepEqual(retreated.guard, [fixture.fortPos.col, fixture.fortPos.row, 'garrison', ['shangyong']]);
    assert.equal(retreated.fort, 'shu');

    assert.match(await fight.innerText(), /发动攻城/);
    await fight.dblclick();
    for (const [index, type] of ['ambush', 'camp', 'siege'].entries()) {
      await close.waitFor({ timeout: 25000 });
      const entry = await state();
      assert.equal(entry.current, null);
      assert.equal(entry.report.type, type);
      assert.deepEqual(entry.awards.map(([type]) => type), ['ambush', 'camp', 'siege'].slice(0, index));
      await close.dblclick();
    }
    await report.waitFor({ state: 'hidden' });
    const ended = await state();
    assert.equal(ended.city, 'wei');
    assert.equal(ended.pending, 0);
    assert.equal(ended.report, null);
    assert.deepEqual(ended.reports, []);
    assert.deepEqual(ended.awards.map(([type]) => type), ['ambush', 'camp', 'siege']);
    assert.deepEqual(ended.res, burning.res);
    assert.deepEqual(errors, []);
    console.log('PASS ambush, camp, withdrawal and siege sequence: fire once, garrison returns, three reports award once each');
    await page.reload({ waitUntil: 'domcontentloaded' });
    const stale = await setup(page, 'ambush-fire');
    await page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${stale.playerId}',"]`).click();
    await page.locator(`button[onclick="setAmbush('${stale.playerId}')"]`).click();
    await page.evaluate(() => {
      Object.assign(G.factions.wei.res, { gold: 20000, wood: 20000 });
      checkAmbushTriggers();
      _showNextBattleConfirm();
    });
    await title.getByText(/伏击战/).waitFor();
    await fire.check();
    await page.evaluate(() => {
      const { enemy } = window.battleAudit;
      for (const squad of enemy.squads) squad.troops = 0;
      G.units = G.units.filter(unit => unit !== enemy);
    });
    const readExpired = () => page.evaluate(() => ({
      gold: G.factions.wei.res.gold, wood: G.factions.wei.res.wood,
      troops: getUnitTroops(window.battleAudit.player), status: window.battleAudit.player.status,
      current: Boolean(_currentBattleConfirm), reports: _battleReports.length,
    }));
    const beforeExpired = await readExpired();
    await fight.click();
    await confirm.waitFor({ state: 'hidden' });
    assert.deepEqual(await readExpired(), { ...beforeExpired, status: 'halt', current: false });
    assert.equal(await report.isVisible(), false);
    assert.match(await page.evaluate(() => G.logs[0].msg), /伏击战取消：部队已不在战场/);
    assert.deepEqual(errors, []);
    console.log('PASS expired ambush releases the remaining army without spending fire resources or queuing a report');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
