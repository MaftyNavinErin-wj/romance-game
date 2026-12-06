'use strict';

const assert = require('node:assert/strict');
const { launchGame, reopenSlot, saveSlot } = require('./visual_common');

async function stats(page) {
  await page.locator('.tab[onclick*="stats"]').click();
  return {
    history: await page.evaluate(() => _statsHistory),
    lines: await page.locator('#rightContent polyline').evaluateAll(lines =>
      lines.map(line => line.getAttribute('points'))),
  };
}

async function checkFactionDisplay(page, scenario) {
  const display = await page.locator('#rightContent').evaluate(content => {
    const definitions = getScenarioFactions().map(fid => getFactionDef(fid));
    return {
      names: definitions.map(faction => faction.name),
      colors: definitions.map(faction => faction.color),
      bars: [...content.querySelectorAll('div[title]')].map(bar => bar.title),
      chartColors: [...content.querySelectorAll('polyline')].map(line => line.getAttribute('stroke')),
      labels: [...content.querySelectorAll('span')].map(span => span.textContent.trim()),
      text: content.innerText,
    };
  });
  assert.doesNotMatch(display.text, /undefined/, scenario);
  assert.equal(display.bars.length, display.names.length);
  for (const [index, name] of display.names.entries()) {
    assert.ok(display.bars[index].startsWith(name + ' '), name);
    assert.equal(display.labels.filter(label => label === name).length, 5, name);
  }
  assert.deepEqual(display.chartColors, Array.from({ length: 4 }, () => display.colors).flat());
  if (scenario === '214') {
    assert.deepEqual(display.names, ['魏', '蜀', '吴', '蛮']);
    assert.deepEqual(display.colors, ['#1a5f8a', '#1a7a3a', '#a82a1a', '#8b6914']);
  }
}

async function run(scenario, faction, lineCount) {
  const { browser, page: first } = await launchGame('stats_history_save');
  let page = first;
  try {
    await page.locator('#titleScreen .primary').click();
    await page.locator(`[onclick="onScenarioSelect('${scenario}')"]`).click();
    await page.locator(`[onclick="startAs('${faction}','${scenario}')"]`).click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();

    const fresh = await stats(page);
    assert.deepEqual(fresh, { history: [], lines: [] });
    await saveSlot(page, 1);
    await page.evaluate(async () => {
      const key = SAVE_KEY_PREFIX + 1;
      const legacy = JSON.parse((await _store.get(key)).value);
      delete legacy.__meta._statsHistory;
      await _store.set(key, JSON.stringify(legacy));
    });

    await page.locator('#ffSelect').selectOption('5');
    await page.locator('#btnFastForward').click();
    await page.waitForFunction(() => G.turn === 6 && !_fastForward);
    const before = await stats(page);
    assert.deepEqual(before.history.map(snapshot => snapshot.turn), [2, 3, 4, 5, 6]);
    assert.equal(before.lines.length, lineCount);
    await checkFactionDisplay(page, scenario);

    await saveSlot(page, 2);
    page = await reopenSlot(page, 2);
    const after = await stats(page);
    assert.equal(after.history.length, 5, `${scenario} after cold load`);
    assert.deepEqual(after, before);

    // Fill the length boundary using the actual snapshot writer and renderer,
    // independently of late-game decisions and combat.
    await page.evaluate(() => {
      for (let i = 0; i < _STATS_MAX; i++) {
        G.turn++;
        pushStatsSnapshot();
      }
    });
    const full = await stats(page);
    assert.equal(full.history.length, 40);
    assert.equal(full.history[0].turn, 7);
    assert.equal(full.history.at(-1).turn, 46);
    assert.equal(full.lines.length, lineCount);
    assert.ok(full.lines.every(points => points.split(' ').length === 40));
    await saveSlot(page, 3);
    page = await reopenSlot(page, 3);
    assert.deepEqual(await stats(page), full);

    await page.locator('button[title="返回主菜单"]').click();
    await page.locator('#tsLoadBtn').click();
    await page.locator('.save-slot[data-slot="1"]').click();
    await page.locator('#spBtnAction').click();
    await page.locator('#saveOverlay').waitFor({ state: 'detached' });
    assert.deepEqual(await stats(page), fresh);
    console.log(`${scenario}: ${lineCount} chart lines restored at turn 6, 40-point window restored, legacy slot starts empty`);
  } finally {
    await browser.close();
  }
}

(async () => {
  await run('214', 'wei', 16);
  await run('190', 'caocao', 56);
})().catch(error => { console.error(error); process.exitCode = 1; });
