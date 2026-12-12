'use strict';

const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.PR_CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const at = selector => page.locator(selector);
    const title = at('#titleScreen');
    const load = at('#tsLoadBtn');
    const overlay = at('#saveOverlay');
    const action = at('#spBtnAction');
    const remove = at('#spBtnDelete');
    const slot = number => at(`#saveSlotList [data-slot="${number}"]`);
    const withConfirm = async (button, expected, accept = false) => {
      const confirmation = page.waitForEvent('dialog').then(async dialog => {
        const prompt = { type: dialog.type(), message: dialog.message() };
        if (accept) await dialog.accept();
        else await dialog.dismiss();
        return prompt;
      });
      const [prompt] = await Promise.all([confirmation, button.click()]);
      assert.equal(prompt.type, 'confirm');
      assert.match(prompt.message, expected);
    };
    const closeSlots = async () => {
      await overlay.locator('[onclick="closeSaveLoadPanel()"]').click();
      await overlay.waitFor({ state: 'detached' });
    };
    const gold = () => page.evaluate(() => G.factions[G.playerFac].res.gold);

    await page.goto(pathToFileURL(resolve(__dirname, '../../../project_romance_v181.html')).href);
    await load.waitFor();
    await page.waitForFunction(() => document.getElementById('tsLoadBtn').title === '暂无存档');
    assert.equal(await load.isDisabled(), true);
    await withConfirm(title.locator('[onclick="_exitGame()"]'), /退出游戏/);
    assert.equal(await title.isVisible(), true);
    await title.locator('.ts-btn.primary').click();
    await at('#scenarioScreen .scenario-card').first().click();
    await at('#factionSelectOverlay [onclick^="startAs(\'shu\',"]').click();
    await at('#mapRoot').waitFor();
    const skip = at('#tutOverlay .tut-skip');
    if (await skip.isVisible()) await skip.click();
    const savedGold = await gold();

    await at('[onclick="showSaveLoadPanel(\'save\')"]').click();
    await slot(1).click();
    assert.equal(await action.isEnabled(), true);
    assert.equal(await remove.isDisabled(), true);
    await action.click();
    await slot(1).locator('.slot-fac').waitFor();
    assert.equal(await slot(1).evaluate(element => element.classList.contains('sel')), true,
      'saving keeps the written slot selected');
    await slot(1).click();
    await withConfirm(remove, /删除槽位 1/);
    assert.equal(await slot(1).locator('.slot-fac').count(), 1);
    // Change only gold to give the restored save an unambiguous state marker.
    await page.evaluate(() => { G.factions[G.playerFac].res.gold += 500; });
    await withConfirm(action, /槽位 1.*覆盖/);
    assert.equal(await gold(), savedGold + 500);
    await slot(2).click();
    await action.click();
    await slot(2).locator('.slot-fac').waitFor();
    await closeSlots();

    const menu = at('[title="返回主菜单"]');
    await withConfirm(menu, /返回主菜单/);
    assert.equal(await title.count(), 0);
    await withConfirm(menu, /返回主菜单/, true);
    await load.click();
    await slot(3).click();
    assert.equal(await action.isDisabled(), true);
    assert.equal(await remove.isDisabled(), true);
    await slot(1).click();
    await withConfirm(action, /读取槽位 1/);
    assert.equal(await overlay.isVisible(), true);
    assert.equal(await title.isVisible(), true);
    await withConfirm(action, /读取槽位 1/, true);
    await overlay.waitFor({ state: 'detached' });
    await at('#mapRoot').waitFor();
    assert.equal(await title.count(), 0);
    assert.equal(await gold(), savedGold, 'cancelled overwrite preserves the saved state');
    assert.equal(await page.evaluate(() => G.playerFac), 'shu');

    await withConfirm(menu, /返回主菜单/, true);
    await load.click();
    await slot(1).click();
    await withConfirm(remove, /删除槽位 1/, true);
    await slot(1).locator('.slot-empty').waitFor();
    assert.equal(await slot(2).locator('.slot-fac').count(), 1);
    await closeSlots();
    assert.equal(await load.isEnabled(), true, 'a remaining slot keeps title load enabled');
    await load.click();
    await slot(2).click();
    await withConfirm(remove, /删除槽位 2/, true);
    await slot(2).locator('.slot-empty').waitFor();
    await closeSlots();
    assert.equal(await load.isDisabled(), true, 'deleting the last slot disables title load');
    await page.reload();
    await page.waitForFunction(() => document.getElementById('tsLoadBtn').title === '暂无存档');
    assert.equal(await load.isDisabled(), true);
    assert.deepEqual(errors, []);
    console.log('PASS title exit and menu cancellation, save slot selection, overwrite cancellation, title load and slot deletion');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
