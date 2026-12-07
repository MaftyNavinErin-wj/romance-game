'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks, saveSlot, reopenSlot } = require('./visual_common');

async function battleState(page, ids) {
  return page.evaluate(ids => ({
    owner: G.cities.hanzhong.fac,
    cityGarrison: G.cities.hanzhong.garrison,
    units: ids.map(id => {
      const unit = G.units.find(u => u.id === id);
      if (!unit) return null;
      return {
        troops: getUnitTroops(unit),
        hex: [unit.hq, unit.hr],
        status: unit.status,
        siegeTarget: unit.siegeTarget ?? null,
        siegeTurns: unit._siegeTurnCount ?? 0,
      };
    }),
  }), ids);
}

async function run(mode) {
  const { browser, page, consoleCollector } = await launchGame('siege_sortie', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    await start214ShuViaClicks(page);
    const ids = await page.evaluate(mode => {
      const besieger = G.units.find(u => u.squads[0]?.genName === '曹操');
      const defender = G.units.find(u => u.squads[0]?.genName === '赵云');
      const { q, r } = CITY_MAP.hanzhong;
      const outside = hexNeighbors(q, r).find(({ col, row }) => {
        const key = hkey(col, row);
        return !HEX_CITY[key] && ['plain', 'hill', 'forest'].includes(HEX_TERRAIN[key]);
      });
      Object.assign(besieger, {
        hq: outside.col, hr: outside.row, status: 'siege',
        siegeTarget: 'hanzhong', _siegeTurnCount: 3,
      });
      Object.assign(defender, { hq: q, hr: r, status: 'garrison' });
      const playerWins = mode === 'defender-win';
      defender.squads.forEach(sq => { sq.troops = playerWins ? 2200 : 1350; });
      besieger.squads.forEach(sq => { sq.troops = playerWins ? 700 : 2200; });
      G.units = [defender, besieger];
      G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
      G.fog.shu[hkey(outside.col, outside.row)] = FOG_VISIBLE;
      Math.random = () => mode === 'cancel' ? 0.01 : 0.5;
      if (mode === 'cancel') {
        besieger.squads.forEach(sq => { sq.morale = 11; });
        defender.squads.forEach(sq => { sq.troops = 150; });
        handleCityClick('hanzhong');
      } else {
        aiInitiateBattle(besieger, defender);
      }
      return [defender.id, besieger.id];
    }, mode);
    const before = await battleState(page, ids);
    if (mode === 'cancel') {
      await page.getByRole('button', { name: /出城迎击/ }).click();
      await page.locator('#battleConfirmModal').waitFor();
      await page.locator('#bcBtnRetreat').click();
      const after = await battleState(page, ids);
      assert.deepEqual(after.units[1], before.units[1], '撤退后围城方保持原位、兵力和围城状态');
      assert.notDeepEqual(after.units[0].hex, before.units[0].hex);
      assert.equal(after.units[0].troops, before.units[0].troops);
      assert.equal(await page.locator('#battleModal').isVisible(), false);
      await saveSlot(page, 1);
      assert.deepEqual(await battleState(await reopenSlot(page, 1), ids), after);
      consoleCollector.assertClean();
      console.log('PASS 城池面板出城迎击选择撤退：围城方状态、守方撤退及存读。');
      return;
    }

    await page.locator('#battleConfirmModal').waitFor();
    await page.getByRole('button', { name: /出城迎战/ }).click();
    const reportModal = page.locator('#battleModal');
    await reportModal.waitFor({ timeout: 20000 });
    assert.match(await reportModal.innerText(), /汉中/);
    const report = await page.evaluate(() => {
      const { atkWins, atkFac, defFac, atkTroops, defTroops, atkLost, defLost, pursued } = _currentBattleReport;
      const pursuitLoss = G.logs.filter(entry => /撤退被追击，损失\d+人/.test(entry.msg))
        .reduce((sum, entry) => sum + Number(entry.msg.match(/损失(\d+)人/)[1]), 0);
      return { atkWins, atkFac, defFac, atkTroops, defTroops, atkLost, defLost, pursued, pursuitLoss };
    });
    const after = await battleState(page, ids);

    const attackerWon = mode === 'besieger-win';
    assert.deepEqual([report.atkFac, report.defFac, report.atkWins], ['wei', 'shu', attackerWon]);
    assert.deepEqual([report.defTroops, report.atkTroops], before.units.map(unit => unit.troops));
    assert.equal(after.owner, before.owner);
    assert.equal(after.cityGarrison, before.cityGarrison);
    const remaining = [report.defTroops - report.defLost, report.atkTroops - report.atkLost];
    remaining[attackerWon ? 0 : 1] -= report.pursuitLoss;
    assert.deepEqual(after.units.map(unit => unit?.troops ?? 0), remaining);
    assert.ok(after.units.every(Boolean), '夹具应让双方都有幸存者');
    if (!attackerWon) {
      assert.deepEqual(after.units[0].hex, before.units[0].hex);
      assert.equal(after.units[0].status, 'garrison');
      assert.notDeepEqual(after.units[1].hex, before.units[1].hex);
      assert.deepEqual([after.units[1].status, after.units[1].siegeTarget, after.units[1].siegeTurns], ['halt', null, 0]);
    } else {
      assert.deepEqual(after.units[1].hex, before.units[1].hex);
      assert.deepEqual([after.units[1].status, after.units[1].siegeTarget, after.units[1].siegeTurns], ['siege', 'hanzhong', 3]);
    }
    await reportModal.locator('button[onclick="closeBattleModal()"]').click();
    await saveSlot(page, 1);
    assert.deepEqual(await battleState(await reopenSlot(page, 1), ids), after);
    consoleCollector.assertClean();
    console.log('PASS 攻城弹窗出城迎战', mode, report);
  } finally {
    await browser.close();
  }
}

(async () => {
  for (const mode of process.argv.slice(2).length ? process.argv.slice(2) : ['defender-win', 'besieger-win', 'cancel']) {
    await run(mode);
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
