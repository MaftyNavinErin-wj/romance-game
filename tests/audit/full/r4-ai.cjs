'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

async function run(format, mixed) {
  const { browser, page } = await launchGame('r4-ai');
  const payloads = [];
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  try {
    await page.locator('#titleScreen .primary').click();
    await page.locator("[onclick=\"onScenarioSelect('214')\"]").click();
    await page.locator("[onclick=\"startAs('wei','214')\"]").click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
    const initial = await page.evaluate(format => {
      Object.assign(_claudeAI, {
        enabled: true, apiFormat: format, proxyUrl: '',
        endpoint: 'https://romance-fixture.invalid/decisions', apiKey: '',
      });
      return { turn: G.turn, tax: G.factions.wei.taxId, eligible: getScenarioFactions().filter(fid =>
        fid !== G.playerFac && Object.values(G.cities).filter(c => c.fac === fid).length >= 2) };
    }, format);
    await page.route('https://romance-fixture.invalid/decisions', async route => {
      const request = route.request().postDataJSON();
      const prompt = request.messages.at(-1).content;
      const state = JSON.parse(prompt.split('\n')[1]);
      payloads.push(state);
      const actions = [{ type: 'set_tax', level: 'harsh' }];
      if (mixed) actions.unshift(null);
      const result = JSON.stringify({ actions, thinking: '税制检查', strategy_intent: '囤粮' });
      const response = format === 'openai'
        ? { choices: [{message: {content: result}}], usage: {total_tokens: 11} }
        : { content: [{type: 'text', text: result}], usage: {input_tokens: 6, output_tokens: 5} };
      await route.fulfill({json: response});
    });
    await page.locator('#btnTurn').click();
    await page.waitForFunction(turn => G.turn > turn && !document.getElementById('btnTurn').disabled, initial.turn);
    const actual = await page.evaluate(() => ({
      tax: Object.fromEntries(getScenarioFactions().map(fid => [fid, G.factions[fid].taxId])),
      strategy: Object.fromEntries(Object.entries(_claudeAI._strategyMemory).map(([fid, s]) => [fid, s.strategy_intent])),
      tokens: _claudeAI._totalTokens,
      applied: G.logs.filter(l => l.msg.includes('条指令执行')).map(l => l.msg),
    }));
    assert.deepEqual(errors, []);
    assert.deepEqual(payloads.map(s => s.fid).sort(), initial.eligible.sort());
    for (const state of payloads) {
      assert.ok(state.cities.length >= 2 && Number.isFinite(state.econ.gold));
      assert.equal(actual.strategy[state.fid], '囤粮');
      assert.equal(actual.tax[state.fid], 'harsh', state.fid + ' valid order must survive another invalid order');
    }
    assert.equal(actual.tax.wei, initial.tax);
    assert.equal(actual.tokens, initial.eligible.length * 11);
    console.log(JSON.stringify({ format, mixed, factions: initial.eligible, taxes: actual.tax, tokens: actual.tokens }));
  } finally { await browser.close(); }
}

(async () => {
  for (const format of ['anthropic','openai']) await run(format, false);
  await run('openai', true);
})().catch(e => { console.error(e); process.exitCode = 1; });
