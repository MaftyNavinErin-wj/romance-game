'use strict';
const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

async function start(page) {
  await page.locator('#titleScreen .primary').click();
  await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
  await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
  const skip = page.locator('.tut-skip');
  if (await skip.isVisible()) await skip.click();
}

async function main() {
  const { browser, page } = await launchGame('r4-ai-stale-response');
  page.setDefaultTimeout(10000);
  page.on('dialog', dialog => dialog.accept());
  const endpoint = 'https://romance-fixture.invalid/delayed';
  let release, firstRequest;
  const ready = new Promise(resolve => { firstRequest = resolve; });
  const hold = new Promise(resolve => { release = resolve; });
  let requests = 0;
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.route(endpoint, async route => {
      if (++requests === 1) {
        firstRequest();
        await hold;
      }
      await route.fulfill({ json: {
        choices: [{ message: { content: JSON.stringify({
          actions: [{ type: 'set_tax', level: 'harsh' }], strategy_intent: '上一局的延迟回复',
        }) } }],
      } });
    });
    await start(page);
    await page.evaluate(endpoint => {
      Object.assign(_claudeAI, { enabled: true, apiFormat: 'openai', proxyUrl: '', endpoint });
    }, endpoint);
    await page.locator('#btnTurn').click();
    await Promise.race([
      ready,
      page.waitForEvent('pageerror').then(error => { throw error; }),
    ]);

    const menu = page.locator('button[title="返回主菜单"]');
    await menu.press('Enter');
    await start(page);
    const before = await page.evaluate(() => ({
      turn: G.turn, taxes: ['shu', 'wu'].map(fid => G.factions[fid].taxId), logs: G.logs.length,
    }));
    const reply = page.waitForResponse(endpoint);
    release();
    await (await reply).finished();
    await page.waitForFunction(() => !document.getElementById('btnTurn').disabled);
    await page.waitForTimeout(750);
    const after = await page.evaluate(() => ({
      turn: G.turn, taxes: ['shu', 'wu'].map(fid => G.factions[fid].taxId), logs: G.logs.length,
      intent: _claudeAI._strategyMemory.shu?.strategy_intent ?? null,
    }));
    assert.deepEqual(after, { ...before, intent: null });
    assert.equal(requests, 1);
    assert.deepEqual(errors, []);
    console.log('PASS delayed AI response cannot modify a new game');
  } finally {
    release();
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
