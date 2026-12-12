'use strict';

const assert = require('node:assert/strict');
const { launchGame, saveSlot } = require('../../visual_common');

const goldFixture = 987654;
const state = page => page.evaluate(() => ({
  scenario: G.scenarioId, fac: G.playerFac, turn: G.turn, gold: G.factions[G.playerFac].res.gold,
  units: G.units.map(u => [u.id, u.fac, u.hq, u.hr, getUnitTroops(u)]),
}));

async function start(page, scenario, faction) {
  await page.locator('#titleScreen .primary').click();
  await page.locator(`[onclick="onScenarioSelect('${scenario}')"]:visible`).click();
  await page.locator(`[onclick="startAs('${faction}','${scenario}')"]:visible`).click();
  if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
}

async function installClipboard(context) {
  await context.addInitScript(() => {
    const stub = { text: '', reads: 0, writes: 0, rejectWrite: false };
    const isolated = Object.freeze({
      async readText() {
        stub.reads++;
        return stub.text;
      },
      async writeText(text) {
        stub.writes++;
        if (stub.rejectWrite) throw new Error('fixture write denied');
        stub.text = text;
      },
    });
    Object.defineProperty(navigator, 'clipboard', { value: isolated, configurable: false, writable: false });
    window.debugClipboardFixture = stub;
  });
}

async function run(launch = launchGame) {
  const { browser, context, page, consoleCollector } = await launch('r16-debug-save-isolation', installClipboard);
  try {
    const plain = page.url();
    await page.goto(plain + '#debug');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.debugClipboardFixture &&
      Object.getOwnPropertyDescriptor(navigator, 'clipboard')?.writable === false);
    page.on('dialog', dialog => dialog.accept());
    await start(page, '214', 'wei');
    await page.waitForFunction(() => _debug.ready);
    const ordinary = await state(page);
    await saveSlot(page, 1);
    const ordinarySnapshot = await page.evaluate(async () => (await _store.get(SAVE_KEY_PREFIX + 1)).value);

    const corner = page.locator('#_dbg_corner');
    const toast = page.locator('#_dbg_toast');
    const openSection = id => page.locator(`[data-sec="${id}"] .dbg-section-header`).click();
    const saveButton = action => page.locator(`#_dbg_panel [data-sv="${action}"][data-n="1"]`);
    const exportButton = page.locator('#_dbg_sv_export');
    const importButton = page.locator('#_dbg_sv_import');
    await corner.click();
    await openSection('rs');
    await page.locator('#_dbg_rs_fac').selectOption('wei');
    await page.locator('#_dbg_rs_gold').fill(String(goldFixture));
    await page.locator('#_dbg_rs_apply').click();
    await openSection('rs');
    await openSection('sv');
    const debugged = await state(page);
    assert.deepEqual(debugged, { ...ordinary, gold: goldFixture });
    await saveButton('save').click();
    assert.match(await page.locator('#_dbg_sv_label_1').innerText(), /第1旬/);

    await page.evaluate(() => { debugClipboardFixture.rejectWrite = true; });
    await exportButton.click();
    assert.match(await toast.innerText(), /导出失败: fixture write denied/);
    assert.equal(await page.evaluate(() => debugClipboardFixture.text), '');
    await page.evaluate(() => { debugClipboardFixture.rejectWrite = false; });
    await exportButton.click();
    assert.match(await toast.innerText(), /已复制到剪贴板/);
    const exported = await page.evaluate(() => debugClipboardFixture.text);
    const wrapper = JSON.parse(exported);
    assert.deepEqual([wrapper.version, wrapper.turn, wrapper.fac], [175, 1, 'wei']);
    assert.equal(JSON.parse(wrapper.data).factions.wei.res.gold, goldFixture);
    assert.ok(Number.isFinite(Date.parse(wrapper.savedAt)));

    await corner.click();
    await page.locator('button[title="返回主菜单"]').click();
    await start(page, '190', 'caocao');
    const fresh = await state(page);
    assert.equal(fresh.scenario, '190');
    assert.equal(fresh.fac, 'caocao');
    assert.equal(fresh.turn, 1);
    assert.notEqual(fresh.gold, goldFixture);
    await corner.click();
    for (const [text, reason] of [['', /剪贴板为空/], ['{}', /无data字段/]]) {
      await page.evaluate(text => { debugClipboardFixture.text = text; }, text);
      await importButton.click();
      assert.match(await toast.innerText(), reason);
      assert.deepEqual(await state(page), fresh);
    }
    await page.evaluate(text => { debugClipboardFixture.text = text; }, exported);
    await importButton.click();
    assert.match(await toast.innerText(), /载入: 第1旬/);
    assert.deepEqual(await state(page), debugged);
    assert.deepEqual(await page.evaluate(() => [debugClipboardFixture.reads, debugClipboardFixture.writes]), [3, 2]);
    assert.equal(await page.evaluate(async () => (await _store.get(SAVE_KEY_PREFIX + 1)).value), ordinarySnapshot);

    await saveButton('del').click();
    assert.equal(await page.locator('#_dbg_sv_label_1').innerText(), '(空)');
    assert.equal(await page.evaluate(async () => (await _store.get(SAVE_KEY_PREFIX + 1)).value), ordinarySnapshot);
    const normal = await context.newPage();
    normal.on('dialog', dialog => dialog.accept());
    await normal.goto(plain, { waitUntil: 'domcontentloaded' });
    assert.equal(await normal.evaluate(() => typeof window._debug), 'undefined');
    await normal.locator('#tsLoadBtn').click();
    await normal.locator('.save-slot[data-slot="1"]').click();
    await normal.locator('#spBtnAction').click();
    await normal.locator('#saveOverlay').waitFor({ state: 'detached' });
    assert.deepEqual(await state(normal), ordinary);
    assert.equal(await normal.locator('#_dbg_corner').count(), 0);

    const issues = consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED'));
    assert.equal(issues.length, 3);
    assert.equal(issues.filter(issue => issue.includes('[Debug] import:')).length, 2);
    assert.equal(issues.filter(issue => issue.includes('[Debug] export:')).length, 1);
    console.log('in-memory clipboard round trip, invalid input, new scenario, and normal slot isolation');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
