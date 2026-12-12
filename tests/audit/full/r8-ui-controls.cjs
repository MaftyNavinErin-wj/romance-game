'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

async function main() {
  const { browser, page } = await launchGame('r8-ui-controls');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const at = selector => page.locator(selector);
  const clickHandler = handler => at(`[onclick="${handler}"]`).click();
  const tab = name => at(`.tab[onclick="switchTab('${name}')"]`).click();
  try {
    page.setDefaultTimeout(5000);
    await start214ShuViaClicks(page);

    const help = at('#tabHelpOverlay');
    await at('.tab-help-btn[onclick*="showTabHelp(\'ai\')"]').click();
    assert.match(await help.locator('.tab-help-title').innerText(), /AI/);
    const section = help.locator('.thp-sec').first();
    assert.equal(await section.locator('.thp-sec-body').isVisible(), false);
    await section.locator('.thp-sec-btn').click();
    assert.equal(await section.locator('.thp-sec-body').isVisible(), true);
    await help.locator('.tab-help-close').click();
    assert.equal(await help.count(), 0);
    await at('.tab-help-btn[onclick*="showTabHelp(\'ai\')"]').click();
    await help.click({ position: { x: 4, y: 4 } });
    assert.equal(await help.count(), 0);

    // These are configuration-only interactions. No turn is advanced or API requested.
    const toggle = at('#btnClaudeAI');
    const modal = at('#aiKeyModal');
    const format = at('#aiFormatSelect');
    const endpoint = at('#aiEndpointInput');
    const model = at('#aiModelSelect');
    const custom = at('#aiModelInput');
    const key = at('#aiKeyInput');
    const config = () => page.evaluate(() => {
      const { enabled, apiFormat, endpoint, model, apiKey } = _claudeAI;
      return { enabled, apiFormat, endpoint, model, hasKey: Boolean(apiKey) };
    });
    const initial = await config();
    await toggle.click();
    await format.selectOption('openai');
    assert.match(await endpoint.inputValue(), /chat\/completions$/);
    assert.equal(await custom.isVisible(), false);
    await format.selectOption('anthropic');
    assert.match(await endpoint.inputValue(), /\/v1\/messages$/);
    assert.equal(await custom.isVisible(), true);
    await model.selectOption('anthropic/claude-opus-4');
    assert.equal(await custom.isVisible(), false);
    await model.selectOption('_custom');
    assert.equal(await custom.isVisible(), true);
    await modal.getByRole('button', { name: '取消' }).click();
    assert.equal(await modal.isVisible(), false);
    assert.deepEqual(await config(), initial);
    await toggle.click();
    assert.equal(await format.inputValue(), initial.apiFormat || 'anthropic');
    await clickHandler('_confirmApiKey()');
    assert.deepEqual(await config(), initial);
    assert.equal(await modal.isVisible(), true);
    await endpoint.fill('https://romance-fixture.invalid/v1/messages');
    await model.selectOption('_custom');
    await custom.fill('ui-test-model');
    await key.fill('ui-test-placeholder');
    await clickHandler('_confirmApiKey()');
    assert.equal(await modal.isVisible(), false);
    assert.match(await toggle.innerText(), /Claude AI/);
    assert.deepEqual(await config(), {
      enabled: true, apiFormat: initial.apiFormat || 'anthropic',
      endpoint: 'https://romance-fixture.invalid/v1/messages', model: 'ui-test-model', hasKey: true,
    });
    await toggle.click();
    assert.deepEqual(await config(), { ...await config(), enabled: false });
    assert.match(await toggle.innerText(), /规则AI/);
    await toggle.click();
    assert.equal((await config()).enabled, true);
    await toggle.click();

    await tab('faction');
    const modifier = at('#rightContent [onclick*="showFacModBreakdown("]').first();
    const [, person, faction] = (await modifier.getAttribute('onclick')).match(/,'([^']+)','([^']+)'\)/);
    const value = await page.evaluate(name => (G.genFactionMod[name] || 0).toFixed(0), person);
    assert.equal(faction, 'shu');
    await modifier.click();
    const breakdown = at('#bdTip');
    assert.match(await breakdown.innerText(), new RegExp(person));
    assert.match(await breakdown.innerText(), new RegExp(value.replace('-', '\\-')));
    await page.mouse.click(8, 8);
    assert.equal(await breakdown.isVisible(), false);
    assert.deepEqual(errors, []);
    console.log('PASS help sections and close, API configuration cancellation and toggle, faction loyalty breakdown');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
