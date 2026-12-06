'use strict';

const assert = require('node:assert/strict');
const { launchGame, saveSlot, reopenSlot } = require('./visual_common');

const envoy = '#_envoyModal';

async function startWei(page) {
  await page.locator('#titleScreen .primary').click();
  await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
  await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
  await page.evaluate(() => { if (document.getElementById('tutOverlay')) closeTutorial(); });
}

async function dispatchToWu(page) {
  await page.locator('.tab[onclick="switchTab(\'scheme\')"]').click();
  const button = page.locator('[onclick="stratEnvoy(\'wu\')"]');
  await button.evaluate(el => {
    const original = Math.random;
    Math.random = () => 0;
    try { el.click(); } finally { Math.random = original; }
  });
  const dispatched = await page.evaluate(() => G._pendingEnvoyIntel);
  assert.deepEqual(dispatched, [{ targetFid: 'wu', turn: 1 }]);
}

async function holdEnvoyDelay(page) {
  await page.evaluate(() => {
    window.heldEnvoyTimers = [];
    const schedule = window.setTimeout;
    window.setTimeout = function(callback, delay, ...args) {
      if (delay === 800 && /envoy/i.test(callback.toString())) {
        heldEnvoyTimers.push(callback);
        return;
      }
      return schedule.call(this, callback, delay, ...args);
    };
  });
}

async function state(page) {
  return page.evaluate(() => ({
    turn: G.turn,
    gold: G.factions.wei.res.gold,
    friendship: G.diplo['wei-wu'].rel,
    cooldown: G.strategyCD.wei.envoy,
    arrivals: G.logs.filter(entry => entry.msg.includes('使者归来')).length,
  }));
}

async function freshPage(context) {
  const page = await context.newPage();
  page.on('dialog', dialog => dialog.accept());
  await page.goto(context.pages()[0].url(), { waitUntil: 'domcontentloaded' });
  await startWei(page);
  return page;
}

async function checkSameTurnEvent(context) {
  let page = await freshPage(context);
  await dispatchToWu(page);
  // A second valid report is already waiting in the save queue. The normal
  // dispatch cooldown prevents creating two reports from consecutive clicks.
  await page.evaluate(() => G._pendingEnvoyIntel.push({ targetFid: 'shu', turn: 1 }));
  await holdEnvoyDelay(page);
  await page.locator('#btnTurn').click();
  await page.waitForFunction(() => heldEnvoyTimers.length === 1);
  const aid = page.locator('#eventModal').getByText('① 接受资助', { exact: true });
  await aid.waitFor({ timeout: 3000 });
  await page.evaluate(() => heldEnvoyTimers.shift()());
  assert.equal(await page.locator(envoy).count(), 0);
  await saveSlot(page, 4);

  page = await reopenSlot(page, 4);
  const restoredAid = page.locator('#eventModal').getByText('① 接受资助', { exact: true });
  await restoredAid.waitFor();
  assert.equal(await page.locator(envoy).count(), 0);
  const beforeGold = (await state(page)).gold;
  await restoredAid.click();
  const tower = page.locator('#eventModal').getByText('① 修建铜雀台', { exact: true });
  await tower.waitFor();
  assert.equal(await page.locator(envoy).count(), 0);
  assert.equal((await state(page)).gold, beforeGold + 500);
  await tower.click();
  await page.locator(envoy).waitFor({ timeout: 3000 });
  assert.equal((await state(page)).gold, beforeGold - 300);
  assert.equal((await state(page)).turn, 2);
  assert.equal(await page.evaluate(() => G._eventFired.bronze_tower), 2);
  assert.match(await page.locator(envoy).innerText(), /通使·.*吴.*情报/);
  await page.locator(envoy).getByRole('button', { name: '知悉' }).click();
  assert.equal(await page.locator(envoy).count(), 0);
  assert.deepEqual(await page.evaluate(() => G._pendingEnvoyIntel), [{ targetFid: 'shu', turn: 1 }]);
  await page.evaluate(() => { rollEventsV2 = () => {}; });
  await page.locator('#btnTurn').click();
  await page.locator(envoy).waitFor({ timeout: 3000 });
  assert.match(await page.locator(envoy).innerText(), /通使·.*蜀.*情报/);
  assert.equal((await state(page)).turn, 3);
  await page.locator(envoy).click({ position: { x: 5, y: 5 } });
  assert.equal(await page.locator(envoy).count(), 0);
  console.log('同旬先处理资助与铜雀台各一次，再查阅吴方情报，第 3 旬才查阅第二份。');
  await page.close();
}

async function checkNewGameAndFastForward(context) {
  const page = await freshPage(context);
  await page.evaluate(() => { rollEventsV2 = () => {}; });
  await dispatchToWu(page);
  await holdEnvoyDelay(page);
  await page.locator('#btnTurn').click();
  await page.waitForFunction(() => heldEnvoyTimers.length === 1);
  await page.locator('.tab[onclick="switchTab(\'stats\')"]').click();
  await page.getByRole('button', { name: '↻ 主菜单' }).click();
  await page.locator('#titleScreen').waitFor();
  await startWei(page);
  await page.evaluate(() => heldEnvoyTimers.shift()());
  assert.equal(await page.locator(envoy).count(), 0);
  assert.equal((await state(page)).arrivals, 0);

  await dispatchToWu(page);
  await page.locator('.tab[onclick="switchTab(\'stats\')"]').click();
  await page.locator('#btnFastForward').click();
  await page.waitForFunction(() => G.turn === 6 && !_fastForward);
  assert.equal(await page.locator(envoy).count(), 0);
  assert.equal((await state(page)).arrivals, 0);
  assert.deepEqual(await page.evaluate(() => G._pendingEnvoyIntel), []);
  console.log('上一局延迟回调在新局失效，快进清空待回报且无归来日志。');
  await page.close();
}

async function main() {
  const { browser, context, page: first, consoleCollector } = await launchGame('envoy_intel_save', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ contentType: 'text/css', body: '' })));
  try {
    let page = first;
    await startWei(page);
    await page.evaluate(() => { rollEventsV2 = () => {}; });
    await dispatchToWu(page);
    await holdEnvoyDelay(page);
    await page.locator('#btnTurn').click();
    await page.waitForFunction(() => heldEnvoyTimers.length === 1);
    assert.equal(await page.locator(envoy).count(), 0);
    const scheduledState = await state(page);
    assert.equal(scheduledState.turn, 2);
    assert.equal(scheduledState.arrivals, 1);
    await saveSlot(page, 1);
    await page.evaluate(() => heldEnvoyTimers.shift()());
    const expected = await page.locator(envoy).innerText();
    await saveSlot(page, 2);

    page = await reopenSlot(page, 1);
    await page.locator(envoy).waitFor({ timeout: 2000 });
    assert.equal(await page.locator(envoy).innerText(), expected);
    assert.deepEqual(await state(page), scheduledState);

    page = await reopenSlot(page, 2);
    await page.locator(envoy).waitFor({ timeout: 2000 });
    assert.equal(await page.locator(envoy).innerText(), expected);
    await page.locator(envoy).getByRole('button', { name: '知悉' }).click();
    assert.deepEqual(await state(page), scheduledState);
    await saveSlot(page, 3);
    page = await reopenSlot(page, 3);
    assert.equal(await page.locator(envoy).count(), 0);
    assert.deepEqual(await state(page), scheduledState);
    console.log('旬末排程及弹窗已打开时存档均恢复同一回报，确认后存读不复出。');

    await checkSameTurnEvent(context);
    await checkNewGameAndFastForward(context);
    consoleCollector.assertClean();
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
