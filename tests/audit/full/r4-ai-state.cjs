'use strict';

const assert = require('node:assert/strict');
const { launchGame, reopenSlot, saveSlot } = require('../../visual_common');

const endpoint = 'https://romance-fixture.invalid/decisions';
const fixtureKey = 'local-ai-state-fixture';

async function openGame(page) {
  await page.locator('#titleScreen .primary').click();
  await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
  await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
  const skip = page.locator('.tut-skip');
  if (await skip.isVisible()) await skip.click();
}

async function readSlot(page, slot) {
  await page.evaluate(() => showSaveLoadPanel('load'));
  await page.locator(`.save-slot[data-slot="${slot}"]`).click();
  await page.locator('#spBtnAction').click();
  await page.locator('#saveOverlay').waitFor({ state: 'detached' });
}

async function nextTurn(page) {
  const before = await page.evaluate(() => G.turn);
  await page.locator('#btnTurn').click();
  await page.waitForFunction(turn => G.turn > turn && !document.getElementById('btnTurn').disabled, before);
}

function getMemory(page) {
  return page.evaluate(() => ({
    strategy: _claudeAI._strategyMemory,
    intel: _claudeAI._intelHistory,
    lastStrategicTurn: _claudeAI._lastStrategicTurn,
    snapshot: _claudeAI._lastSnapshot,
  }));
}

async function main() {
  const { browser, page } = await launchGame('r4-ai-state');
  page.setDefaultTimeout(12000);
  page.on('dialog', dialog => dialog.accept());
  const seen = [];
  let intent = '首局战略标记';
  await page.route(endpoint, async route => {
    const prompt = route.request().postDataJSON().messages.at(-1).content;
    seen.push(prompt);
    await route.fulfill({ json: {
      choices: [{ message: { content: JSON.stringify({
        actions: [{ type: 'set_tax', level: 'harsh' }], strategy_intent: intent,
      }) } }],
      usage: { total_tokens: 10 },
    } });
  });
  try {
    await openGame(page);
    await page.evaluate(({ endpoint, fixtureKey }) => {
      Object.assign(_claudeAI, {
        enabled: true, apiFormat: 'openai', proxyUrl: '', endpoint, apiKey: fixtureKey,
      });
    }, { endpoint, fixtureKey });
    const initial = await getMemory(page);
    await saveSlot(page, 1);
    await page.evaluate(async () => {
      const { value } = await _store.get(SAVE_KEY_PREFIX + 1);
      const legacy = JSON.parse(value);
      delete legacy.__meta.claudeAIState;
      await _store.set(SAVE_KEY_PREFIX + 1, JSON.stringify(legacy));
    });
    await nextTurn(page);
    const saved = await getMemory(page);
    assert.equal(saved.strategy.shu.strategy_intent, intent);
    assert.ok(saved.intel.shu && saved.snapshot.shu);
    await saveSlot(page, 2);
    const data = await page.evaluate(async () => (await _store.get(SAVE_KEY_PREFIX + 2)).value);
    assert.ok(!data.includes(fixtureKey));
    assert.ok(!data.includes(endpoint));

    const issues = [];
    await readSlot(page, 1);
    try { assert.deepEqual(await getMemory(page), initial); }
    catch { issues.push('slot 1 inherited AI memory from a later turn'); }

    await page.locator('button[title="返回主菜单"]').click();
    await openGame(page);
    try { assert.deepEqual(await getMemory(page), initial); }
    catch { issues.push('new game retained the previous AI memory'); }
    intent = '新局战略标记';
    seen.length = 0;
    await nextTurn(page);
    assert.equal(seen.length, 2);
    if (seen.some(prompt => prompt.includes('首局战略标记'))) {
      issues.push('new game prompt included the previous game intent');
    }
    await readSlot(page, 2);
    try { assert.deepEqual(await getMemory(page), saved); }
    catch { issues.push('slot 2 failed to restore its own AI memory at the same turn'); }
    const cold = await reopenSlot(page, 2);
    assert.deepEqual(await getMemory(cold), saved);
    assert.equal(await cold.evaluate(() => _claudeAI.apiKey), '');
    assert.deepEqual(issues, []);
    console.log('PASS AI strategic context is restored per save and cleared for a new game');
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
