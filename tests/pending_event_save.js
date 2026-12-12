'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { launchGame } = require('./visual_common');

async function saveSlot(page, slot) {
  await page.locator('button[title="存档/读档"]').press('Enter');
  const row = page.locator(`.save-slot[data-slot="${slot}"]`);
  await row.click();
  await page.locator('#spBtnAction').click();
  await row.locator('.slot-fac').waitFor();
  await page.locator('#saveOverlay button[onclick="closeSaveLoadPanel()"]').click();
  await page.locator('#saveOverlay').waitFor({ state: 'detached' });
}

async function reopenSlot(page, slot) {
  const url = page.url();
  const context = page.context();
  await page.close();
  const next = await context.newPage();
  next.on('dialog', dialog => dialog.accept());
  await next.goto(url, { waitUntil: 'domcontentloaded' });
  await next.locator('#tsLoadBtn').click();
  await next.locator(`.save-slot[data-slot="${slot}"]`).click();
  await next.locator('#spBtnAction').click();
  await next.locator('#saveOverlay').waitFor({ state: 'detached' });
  return next;
}

// Old saves retain the balance already settled before billet wages were charged.
async function checkChoices(page, saveBetweenEvents = false, expectedGold = 10897) {
  const modal = page.locator('#eventModal');
  const state = () => page.evaluate(() => ({
    gold: G.factions.wei.res.gold,
    gentry: G.cities.xiaopei.gentry,
    pending: G._pendingEvent?.def.id || null,
    queued: G._eventQueue.map(e => e.def.id),
    turn: G.turn,
  }));
  const before = await state();
  assert.equal(before.turn, 2);
  assert.equal(before.gold, expectedGold);
  assert.equal(before.gentry, 73.9);
  assert.equal(before.pending, 'gentry_offer');
  assert.deepEqual(before.queued, ['bronze_tower']);
  if (!(await modal.isVisible())) {
    await page.locator('#btnTurn').click();
    throw new Error('读档后无事件窗；点击推进后 ' + JSON.stringify(await state())
      + '，choices=' + await page.evaluate(() => typeof G._pendingEvent.def.choices));
  }
  assert.equal(await page.evaluate(() => G._pendingEvent.ctx.city === G.cities.xiaopei), true);
  const accept = modal.getByText('① 接受资助', { exact: true });
  if (saveBetweenEvents) {
    // 在 120 ms 的换窗定时器触发前，通过正常槽位写入刚选完第一件的现场。
    assert.equal(await accept.evaluate(label => {
      label.click();
      return saveToSlot(4);
    }), true);
  } else {
    await accept.click();
  }
  const build = modal.getByText('① 修建铜雀台', { exact: true });
  await build.waitFor();
  const middle = await state();
  assert.equal(middle.gold, before.gold + 500);
  assert.equal(middle.gentry, before.gentry + 8);
  assert.equal(middle.pending, 'bronze_tower');
  assert.deepEqual(middle.queued, []);
  await build.click();
  const after = await state();
  assert.equal(after.turn, 2);
  assert.equal(after.gold, middle.gold - 800);
  assert.equal(after.gentry, middle.gentry);
  assert.equal(after.pending, null);
  assert.deepEqual(after.queued, []);
  assert.equal(await modal.isVisible(), false);
  assert.equal(await page.evaluate(() => G._eventFired.bronze_tower), 2);
  await page.locator('#btnTurn').click();
  await page.waitForFunction(() => G.turn === 3);
  console.log(`第 2 → 3 旬，金 ${before.gold} → ${middle.gold} → ${after.gold}，小沛豪族 ${before.gentry} → ${middle.gentry}`);
}

async function main() {
  const { browser, page: first } = await launchGame('pending_event_save');
  try {
    let page = first;
    await page.locator('#titleScreen .primary').click();
    await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
    await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
    await page.evaluate(() => { if (document.getElementById('tutOverlay')) closeTutorial(); });
    // Independently verify the extra 9 gold in the opening payroll.
    const due = await page.evaluate(() => Object.values(G.cities)
      .filter(c => c.fac === 'wei')
      .flatMap(c => c.billetPool || [])
      .filter(p => (p.readyTurn || 0) <= G.turn + 1)
      .reduce((sum,p) => sum + Math.floor(p.troops * 0.008 / 5), 0));
    assert.equal(due, 9);
    await saveSlot(page, 1);
    await page.locator('#btnTurn').click();
    await page.locator('#eventModal').getByText('① 接受资助', { exact: true }).waitFor();
    await saveSlot(page, 2);
    const oldSlot = process.argv[2];
    page = await reopenSlot(page, 2);
    await checkChoices(page, true);
    page = await reopenSlot(page, 4);
    assert.equal(await page.evaluate(() => G.factions.wei.res.gold), 10897 + 500);
    await page.locator('#eventModal').getByText('① 修建铜雀台', { exact: true }).click();
    assert.equal(await page.evaluate(() => G.factions.wei.res.gold), 10897 + 500 - 800);
    assert.equal(await page.evaluate(() => G._pendingEvent), null);
    await page.locator('#btnTurn').click();
    await page.waitForFunction(() => G.turn === 3);
    console.log('两窗之间的存档只续办铜雀台，第 2 → 3 旬');
    if (oldSlot) {
      await page.evaluate(data => localStorage.setItem('pr_save:slot_3', data), fs.readFileSync(oldSlot, 'utf8'));
      page = await reopenSlot(page, 3);
      await checkChoices(page, false, 10906);
    }
    page = await reopenSlot(page, 1);
    assert.equal(await page.evaluate(() => G.turn), 1);
    assert.equal(await page.locator('#eventModal').isVisible(), false);
    await page.locator('#btnTurn').click();
    await page.waitForFunction(() => G.turn === 2);
    console.log('普通存档第 1 → 2 旬');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
