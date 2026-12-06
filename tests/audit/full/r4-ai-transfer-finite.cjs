'use strict';

const assert = require('node:assert/strict');
const { launchGame, reopenSlot, saveSlot } = require('../../visual_common');

function readStocks(page) {
  return page.evaluate(() => Object.fromEntries(
    Object.values(G.cities).map(city => [city.id, city.storage])
  ));
}

async function main() {
  const { browser, page } = await launchGame('r4-ai-transfer-finite');
  try {
    await page.locator('#titleScreen .primary').click();
    await page.locator("[onclick=\"onScenarioSelect('214')\"]").click();
    await page.locator("[onclick=\"startAs('wei','214')\"]").click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();

    const initial = await readStocks(page);
    const invalid = await page.evaluate(() => {
      const transfer = { type: 'transfer_food', from: 'chengdu', to: 'hanzhong' };
      return executeClaudeActions('shu', ['invalid', null, 0, Infinity].map(amount => ({ ...transfer, amount })));
    });
    assert.equal(invalid.executed, 0);
    assert.equal(invalid.skipped, 4);
    assert.deepEqual(await readStocks(page), initial);

    const mixed = await page.evaluate(() => {
      const transfer = { type: 'transfer_food', from: 'chengdu', to: 'hanzhong' };
      return executeClaudeActions('shu', [
        { ...transfer, amount: 'invalid' },
        transfer,
      ]);
    });
    const moved = Math.floor(initial.chengdu / 2);
    assert.equal(mixed.executed, 1);
    assert.equal(mixed.skipped, 1);
    const saved = {
      ...initial, chengdu: initial.chengdu - moved, hanzhong: initial.hanzhong + moved,
    };
    assert.deepEqual(await readStocks(page), saved);

    await saveSlot(page, 1);
    const cold = await reopenSlot(page, 1);
    assert.deepEqual(await readStocks(cold), saved);
    console.log('PASS AI 调粮跳过非法数量，同批有效指令执行，读档保留所有城库存');
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
