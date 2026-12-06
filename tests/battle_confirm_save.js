'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

const blockMessage = '请先完成战前确认再存档';

async function savedSlot(page, slot) {
  return page.evaluate(async idx => (await _store.get(SAVE_KEY_PREFIX + idx))?.value ?? null, slot);
}

async function startWei(page) {
  await page.locator('#titleScreen .primary').click();
  await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
  await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
  await page.evaluate(() => { if (document.getElementById('tutOverlay')) closeTutorial(); });
}

async function queueBattle(page) {
  await page.evaluate(() => {
    const player = G.units.find(u => u.fac === 'wei');
    const enemy = G.units.find(u => u.fac === 'shu');
    // 让同一场受控遭遇战的撤退按钮可用。
    player.squads.forEach(squad => { squad.troops = 20; });
    _pendingBattleConfirms.push({ playerSide: [player], enemySide: [enemy], nodeLabel: '回归测试' });
  });
}

async function showBattle(page) {
  await page.evaluate(() => _showNextBattleConfirm());
  await page.locator('#battleConfirmModal').waitFor();
  assert.deepEqual(await page.evaluate(() => ({
    queued: _pendingBattleConfirms.length,
    current: _currentBattleConfirm?.nodeLabel,
  })), { queued: 0, current: '回归测试' });
}

async function main() {
  const { browser, context, page } = await launchGame('battle_confirm_save');
  try {
    await startWei(page);
    assert.equal(await page.evaluate(() => saveToSlot(1)), true);
    const original = await savedSlot(page, 1);
    assert.ok(original);
    await queueBattle(page);
    assert.equal(await page.evaluate(() => saveToSlot(2)), false);
    assert.equal(await savedSlot(page, 2), null);
    await showBattle(page);

    page.on('dialog', dialog => dialog.accept());
    await page.locator('button[title="存档/读档"]').press('Enter');
    await page.locator('.save-slot[data-slot="2"]').click();
    await page.locator('#spBtnAction').click();
    const saveFeedback = page.locator('.notif').filter({ hasText: /战前确认|存档失败|存档成功/ }).last();
    assert.equal(await saveFeedback.textContent(), blockMessage);
    assert.equal(await savedSlot(page, 2), null);
    assert.equal(await saveFeedback.evaluate(el => {
      const rect = el.getBoundingClientRect();
      return document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === el;
    }), true, '存档提示应显示在浮层上方');
    await page.locator('.save-slot[data-slot="1"]').click();
    await page.locator('#spBtnAction').click();
    assert.equal(await page.locator('.notif').getByText(blockMessage, { exact: true }).count(), 2);
    assert.equal(await savedSlot(page, 1), original);
    await page.locator('#saveOverlay button[onclick="closeSaveLoadPanel()"]').click();
    await page.locator('#battleConfirmModal').waitFor();
    await page.locator('#bcBtnFight').click();

    // 战斗结算后、战报弹出前仍不能保存。
    await page.waitForFunction(() => _battleReports.length > 0);
    assert.equal(await page.evaluate(() => saveToSlot(2)), false);
    assert.equal(await savedSlot(page, 2), null);
    const report = page.locator('#battleModal');
    await report.waitFor();
    assert.equal(await page.evaluate(() => saveToSlot(2)), false);
    assert.equal(await savedSlot(page, 2), null);
    await report.locator('button[onclick="closeBattleModal()"]').click();
    assert.equal(await page.evaluate(() => saveToSlot(2)), true);
    assert.ok(await savedSlot(page, 2));
    console.log('214 魏：待显示及已弹出的战前确认、待显示及已弹出的战报均拦截存档；空槽与已有槽均保留，迎战并关闭战报后可以存档。');

    const retreatPage = await context.newPage();
    await retreatPage.goto(page.url(), { waitUntil: 'domcontentloaded' });
    await startWei(retreatPage);
    await queueBattle(retreatPage);
    // Pin the successful retreat roll for the save-after-retreat control.
    await retreatPage.evaluate(() => { Math.random = () => 0.01; });
    await showBattle(retreatPage);
    assert.equal(await retreatPage.evaluate(() => saveToSlot(3)), false);
    const retreat = retreatPage.locator('#bcBtnRetreat');
    await retreat.click({ timeout: 5000 });
    assert.equal(await retreatPage.evaluate(() => _currentBattleConfirm), null);
    assert.equal(await retreatPage.evaluate(() => saveToSlot(3)), true);
    assert.ok(await savedSlot(retreatPage, 3));
    console.log('214 魏：拒绝存档后仍可选择撤退，撤退后可以存档。');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
