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
        morale: unit.squads.map(sq => sq.morale),
        hasSiegeDebuff: unit.squads.some(sq => !!sq._siegeDebuff),
        hex: [unit.hq, unit.hr],
        status: unit.status,
        siegeTarget: unit.siegeTarget ?? null,
        siegeTurns: unit._siegeTurnCount ?? 0,
      };
    }),
  }), ids);
}

async function run(mode) {
  const { browser, page: firstPage, consoleCollector } = await launchGame('siege_sortie', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    let page = firstPage;
    await start214ShuViaClicks(page);
    const isRetreat = mode.startsWith('retreat');
    const isPanelFight = mode.startsWith('fight');
    const fromCityPanel = isRetreat || isPanelFight;
    const besiegerMorale = mode.endsWith('-low') ? 11 : 75;
    const ids = await page.evaluate(({ mode, isRetreat, fromCityPanel, besiegerMorale }) => {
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
      Math.random = () => isRetreat ? 0.01 : 0.5;
      if (mode === 'retreat-normal') {
        defender._apRemaining = 0;
        besieger._apRemaining = calcUnitAP(besieger);
        Math.random = () => 0.075;
      }
      if (fromCityPanel) {
        besieger.squads.forEach(sq => { sq.morale = besiegerMorale; });
        if (isRetreat) defender.squads.forEach(sq => { sq.troops = 150; });
        handleCityClick('hanzhong');
      } else {
        aiInitiateBattle(besieger, defender);
      }
      return [defender.id, besieger.id];
    }, { mode, isRetreat, fromCityPanel, besiegerMorale });
    const before = await battleState(page, ids);
    if (mode === 'fight-normal') {
      await saveSlot(page, 2);
      await page.getByRole('button', { name: /出城迎击/ }).click();
      await page.locator('#battleConfirmModal').waitFor();
      assert.deepEqual(await battleState(page, ids), before, '打开确认不会改变已存状态');
      assert.equal(await page.evaluate(() => saveToSlot(2)), false);
      page = await reopenSlot(page, 2);
      assert.equal(await page.locator('#battleConfirmModal').isVisible(), false);
      assert.deepEqual(await battleState(page, ids), before);
      await page.evaluate(async id => {
        const key = SAVE_KEY_PREFIX + 2;
        const legacy = JSON.parse((await _store.get(key)).value);
        legacy.units.find(u => u.id === id).squads.forEach(sq => { sq._siegeDebuff = true; });
        await _store.set(key, JSON.stringify(legacy));
      }, ids[1]);
      page = await reopenSlot(page, 2);
      assert.deepEqual(await battleState(page, ids), before, '旧槽只清理临时减益，保留原存士气');
      await page.evaluate(() => {
        handleCityClick('hanzhong');
        Math.random = () => 0.5;
      });
    }
    if (fromCityPanel) {
      await page.getByRole('button', { name: /出城迎击/ }).click();
      await page.locator('#battleConfirmModal').waitFor();
      assert.deepEqual(await battleState(page, ids), before, '战前确认不改变兵力、士气或单位状态');
    }
    if (isRetreat) {
      await page.locator('#bcBtnRetreat').click();
      const after = await battleState(page, ids);
      assert.deepEqual(after.units[1], before.units[1], '撤退后围城方保持原位、兵力和围城状态');
      assert.notDeepEqual(after.units[0].hex, before.units[0].hex);
      if (mode === 'retreat-normal') {
        const pursuitLoss = await page.evaluate(() => {
          const entry = G.logs.find(entry => /撤退被追击，损失\d+人/.test(entry.msg));
          return Number(entry?.msg.match(/损失(\d+)人/)[1]);
        });
        assert.ok(pursuitLoss > 0, '夹具应触发追击损失');
        assert.equal(after.units[0].troops, before.units[0].troops - pursuitLoss);
        assert.deepEqual(after.units[0].morale, before.units[0].morale.map(morale => morale - 8));
      } else {
        assert.equal(after.units[0].troops, before.units[0].troops);
        assert.deepEqual(after.units[0].morale, before.units[0].morale);
      }
      assert.equal(await page.locator('#battleModal').isVisible(), false);
      await saveSlot(page, 1);
      assert.deepEqual(await battleState(await reopenSlot(page, 1), ids), after);
      consoleCollector.assertClean();
      console.log('PASS 城池面板出城迎击选择撤退：围城方状态、守方撤退及存读。');
      return;
    }

    await page.locator('#battleConfirmModal').waitFor();
    if (isPanelFight) {
      await page.evaluate(id => {
        const besieger = G.units.find(u => u.id === id);
        const originalSquadDEF = squadDEF;
        window.__sortieDefenseSamples = [];
        squadDEF = (sq, ...args) => {
          const actual = originalSquadDEF(sq, ...args);
          if (besieger._isDefenderThisBattle && besieger.squads.includes(sq)) {
            const unpenalized = originalSquadDEF({ ...sq, _siegeDebuff: false }, ...args);
            window.__sortieDefenseSamples.push({ actual, unpenalized });
          }
          return actual;
        };
      }, ids[1]);
      await page.locator('#bcBtnFight').click();
    } else {
      await page.getByRole('button', { name: /出城迎战/ }).click();
    }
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

    if (isPanelFight) {
      const samples = await page.evaluate(() => window.__sortieDefenseSamples);
      assert.ok(samples.length > 0, '应取到实际战斗中的围城方防御值');
      for (const { actual, unpenalized } of samples) {
        assert.ok(unpenalized > 0);
        assert.ok(Math.abs(actual - unpenalized * 0.95) < 1e-9, '出城迎战围城方防御乘 0.95');
      }
      assert.deepEqual([report.atkFac, report.defFac], ['shu', 'wei']);
      assert.deepEqual([report.atkTroops, report.defTroops], before.units.map(unit => unit.troops));
      const remaining = [report.atkTroops - report.atkLost, report.defTroops - report.defLost];
      remaining[report.atkWins ? 1 : 0] -= report.pursuitLoss;
      assert.deepEqual(after.units.map(unit => unit?.troops ?? 0), remaining);
      assert.ok(after.units.every(Boolean), '夹具应让双方都有幸存者');
      assert.equal(after.units[1].hasSiegeDebuff, false);
      assert.notDeepEqual(after.units[1].morale, before.units[1].morale, '保留交战正常士气变化');
      await reportModal.locator('button[onclick="closeBattleModal()"]').click();
      await saveSlot(page, 1);
      assert.deepEqual(await battleState(await reopenSlot(page, 1), ids), after);
      consoleCollector.assertClean();
      console.log('PASS 城池面板迎战', mode, report, after.units[1].morale);
      return;
    }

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
  for (const mode of process.argv.slice(2).length ? process.argv.slice(2) : ['defender-win', 'besieger-win', 'retreat-low', 'retreat-normal', 'fight-low', 'fight-normal']) {
    await run(mode);
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
