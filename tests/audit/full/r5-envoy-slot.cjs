'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks, saveSlot, reopenSlot } = require('../../visual_common');

async function main() {
  const { browser, page } = await launchGame('r5-envoy-slot');
  try {
    page.setDefaultTimeout(6000);
    await start214ShuViaClicks(page);
    await page.locator('.tab[onclick="switchTab(\'scheme\')"]').click();
    const envoy = page.locator('button[onclick="stratEnvoy(\'wu\')"]');
    const before = await page.evaluate(() => {
      window.originalRandom = Math.random;
      Math.random = () => 0.01;
      return [G.factions.shu.res.gold, G.diplo['shu-wu'].rel];
    });
    await envoy.click();
    const sent = await page.evaluate(() => {
      Math.random = window.originalRandom;
      return [G.factions.shu.res.gold, G.diplo['shu-wu'].rel, G._pendingEnvoyIntel.length];
    });
    assert.deepEqual(sent, [before[0] - 600, before[1] + 8, 1]);
    // Isolate the 800 ms dispatch window from unrelated random event popups.
    await page.evaluate(() => {
      G._eventCooldown ??= {};
      for (const def of EVENT_DEFS) G._eventCooldown[def.id] = 5;
      const serialize = _serializeG;
      _serializeG = function() {
        window.envoySaveTiming = {
          prePopup: !document.querySelector('#_envoyModal'),
          elapsedMs: Math.round(performance.now() - window.envoyReturnedAt)
        };
        return serialize();
      };
      const writeLog = log;
      log = function(message, ...args) {
        if (message.includes('的使者归来')) window.envoyReturnedAt = performance.now();
        return writeLog(message, ...args);
      };
    });
    await page.locator('#btnTurn').click();
    await page.waitForFunction(() => G.turn === 2 && !document.getElementById('btnTurn').disabled);
    await page.locator('button[title="存档/读档"]').click();
    await page.locator('.save-slot[data-slot="1"]').click();
    await page.locator('#spBtnAction').click();
    await page.locator('.save-slot[data-slot="1"] .slot-fac').waitFor();
    const saved = await page.evaluate(async () => {
      const raw = JSON.parse((await _store.get(SAVE_KEY_PREFIX + 1)).value);
      return {
        ...window.envoySaveTiming,
        gold: raw.factions.shu.res.gold, rel: raw.diplo['shu-wu'].rel,
        turn: raw.turn, returns: raw.logs.filter(l => l.msg.includes('的使者归来')).length
      };
    });
    assert.equal(saved.prePopup, true, 'the real slot must save before the original 800 ms popup');
    assert.equal(saved.returns, 1, 'must already have reached report scheduling');
    await page.locator('#saveOverlay button[onclick="closeSaveLoadPanel()"]').click();
    const live = page.locator('#_envoyModal');
    await live.waitFor({state: 'visible', timeout: 4000});
    const expectedReport = await live.innerText();
    console.log('Live report and saved slot', JSON.stringify({ before, sent, saved }));
    const cold = await reopenSlot(page, 1);
    const modal = cold.locator('#_envoyModal');
    await modal.waitFor({ state: 'visible', timeout: 4000 });
    assert.equal(await modal.innerText(), expectedReport);
    await modal.getByRole('button', { name: '知悉' }).click();
    const observed = await cold.evaluate(() => [G.factions.shu.res.gold, G.diplo['shu-wu'].rel, G.turn,
      G.logs.filter(l => l.msg.includes('的使者归来')).length]);
    assert.deepEqual(observed, [saved.gold, saved.rel, saved.turn, saved.returns]);
    await saveSlot(cold, 2);
    const acknowledged = await reopenSlot(cold, 2);
    await acknowledged.waitForTimeout(1000);
    assert.equal(await acknowledged.locator('#_envoyModal').count(), 0);
    await acknowledged.locator('#btnTurn').click();
    await acknowledged.waitForFunction(() => G.turn === 3 && !document.getElementById('btnTurn').disabled);
    await acknowledged.waitForTimeout(1000);
    assert.equal(await acknowledged.locator('#_envoyModal').count(), 0);
    console.log('PASS real-time slot save and two cold loads', JSON.stringify({ before, sent, saved }));
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
