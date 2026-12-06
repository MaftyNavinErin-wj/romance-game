'use strict';

const assert = require('node:assert/strict');
const { launchGame, reopenSlot, saveSlot } = require('../../visual_common');

const arrival = '#siegeArrivalModal';
const labels = ['⚔ 直接攻城', '🏰 围而不攻'];
const aftermath = '#genericModal button[onclick^="_onSiegeAftermath"]';

async function startWei(page) {
  await page.locator('#titleScreen .primary').click();
  await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
  await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
  if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
}

async function showChoices(page) {
  await page.locator(arrival).waitFor();
  assert.deepEqual((await page.locator(`${arrival} button`).allTextContents()).map(s => s.trim()), labels);
  assert.match(await page.locator(arrival).innerText(), /上庸/);
}

function snapshot(page, unitId) {
  return page.evaluate(id => {
    const unit = G.units.find(u => u.id === id);
    return {
      turn: G.turn,
      status: unit?.status,
      target: unit?.siegeTarget,
      troops: unit ? getUnitTroops(unit) : 0,
      owner: G.cities.shangyong.fac,
      garrison: G.cities.shangyong.garrison,
      pending: _pendingSiegeArrival,
      reports: _battleReports.length + Number(Boolean(_currentBattleReport)),
    };
  }, unitId);
}

async function run({ deferred, attack }) {
  const { browser, page: first } = await launchGame('../../audit/full/siege-arrival-browser');
  let page = first;
  try {
    await startWei(page);
    await saveSlot(page, 1);
    await page.evaluate(async () => {
      const key = SAVE_KEY_PREFIX + 1;
      const slot = JSON.parse((await _store.get(key)).value);
      delete slot.__meta._pendingSiegeArrival; // A slot produced before this field existed.
      await _store.set(key, JSON.stringify(slot));
    });

    const unitId = await page.evaluate(async deferred => {
      const unit = G.units.find(u => u.fac === 'wei');
      const { q, r } = CITY_MAP.shangyong;
      const adjacent = hexNeighbors(q, r).find(({ col, row }) => !isWaterHex(col, row));
      Object.assign(unit, { hq: adjacent.col, hr: adjacent.row, status: 'halt', mobilizingTurns: 0 });
      G.cities.shangyong.garrison = 50;
      G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
      if (deferred) {
        Object.assign(unit, { status: 'march', hexPath: [{ col: q, row: r }], _apSpentThisTurn: false });
        processUnitMovement();
      } else {
        await _execInstantMarch(unit, [{ col: q, row: r }], 1, [], false);
      }
      return unit.id;
    }, deferred);
    if (deferred) assert.equal(await page.locator(arrival).count(), 0);
    else await showChoices(page);
    const before = await snapshot(page, unitId);
    assert.equal(before.status, 'siege');
    assert.deepEqual(before.pending, { unitId, cityId: 'shangyong' });

    await saveSlot(page, 2);
    const saved = await page.evaluate(async () =>
      JSON.parse((await _store.get(SAVE_KEY_PREFIX + 2)).value).__meta._pendingSiegeArrival);
    assert.deepEqual(saved, before.pending);

    page = await reopenSlot(page, 2);
    await showChoices(page);
    assert.deepEqual(await snapshot(page, unitId), before);
    await page.locator('#btnTurn').press('Enter');
    assert.deepEqual(await snapshot(page, unitId), before);
    if (!deferred) {
      await page.evaluate(() => switchTab('stats'));
      await page.locator('#btnFastForward').press('Enter');
      await page.waitForFunction(() => !_fastForward && !document.getElementById('btnTurn').disabled);
      await showChoices(page);
      assert.deepEqual(await snapshot(page, unitId), before);
    }

    const stale = await page.locator(`${arrival} button`).first().elementHandle();
    await page.locator(`${arrival} button`).nth(attack ? 0 : 1).click();
    assert.equal(await page.locator(arrival).count(), 0);
    const settled = await snapshot(page, unitId);
    assert.equal(settled.pending, null);
    assert.equal(settled.turn, before.turn);
    assert.equal(settled.reports, attack ? 1 : 0);
    if (!attack) assert.deepEqual(settled, { ...before, pending: null });
    await stale.evaluate(button => button.click());
    assert.deepEqual(await snapshot(page, unitId), settled);

    if (attack) {
      await page.locator('#battleModal button[onclick="closeBattleModal()"]').click({ timeout: 25000 });
      if (settled.owner === 'wei') await page.locator(aftermath).first().click();
    }
    await saveSlot(page, 3);
    page = await reopenSlot(page, 3);
    assert.equal(await page.locator(arrival).count(), 0);
    assert.equal((await snapshot(page, unitId)).pending, null);

    page = await reopenSlot(page, 2);
    await showChoices(page);
    const obsolete = await page.locator(`${arrival} button`).first().elementHandle();
    await page.evaluate(() => showSaveLoadPanel('load'));
    await page.locator('.save-slot[data-slot="1"]').click();
    await page.locator('#spBtnAction').click();
    await page.locator('#saveOverlay').waitFor({ state: 'detached' });
    assert.equal(await page.locator(arrival).count(), 0);
    assert.equal((await snapshot(page, unitId)).pending, null);
    await obsolete.evaluate(button => button.click());
    assert.equal((await snapshot(page, unitId)).reports, 0);
    await page.locator('#btnTurn').click();
    await page.waitForFunction(() => G.turn === 2);
    console.log(JSON.stringify({ deferred, attack, before, settled }));
  } finally {
    await browser.close();
  }
}

async function fastForwardArrival() {
  const { browser, page } = await launchGame('../../audit/full/siege-arrival-browser');
  try {
    await startWei(page);
    await page.locator('.tab[onclick*="stats"]').click();
    await page.locator('#ffSelect').selectOption('5');
    await page.evaluate(() => {
      const unit = G.units.find(u => u.fac === 'wei');
      const { q, r } = CITY_MAP.shangyong;
      const adjacent = hexNeighbors(q, r).find(({ col, row }) => !isWaterHex(col, row));
      Object.assign(unit, {
        hq: adjacent.col, hr: adjacent.row, status: 'march', mobilizingTurns: 0,
        hexPath: [{ col: q, row: r }],
      });
      G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
      window.siegeFastForwardTrace = [];
      const move = processUnitMovement;
      processUnitMovement = function () {
        move();
        window.siegeFastForwardTrace.push({
          turn: G.turn, fastForward: _fastForward, status: unit.status,
          target: unit.siegeTarget ?? null, pending: _pendingSiegeArrival,
          modal: !!document.getElementById('siegeArrivalModal'),
        });
      };
    });
    await page.locator('#btnFastForward').click();
    await page.waitForFunction(() => !_fastForward && !document.getElementById('btnTurn').disabled);
    const { turn, trace } = await page.evaluate(() => ({ turn: G.turn, trace: window.siegeFastForwardTrace }));
    assert.equal(turn, 6);
    assert.deepEqual(trace.map(step => step.turn), [2, 3, 4, 5, 6]);
    assert.deepEqual(trace[0], {
      turn: 2, fastForward: true, status: 'siege', target: 'shangyong', pending: null, modal: false,
    });
    assert.ok(trace.every(step => step.fastForward && !step.pending && !step.modal));
    assert.equal(await page.locator(arrival).count(), 0);
    console.log(JSON.stringify({ fastForwardArrival: trace }));
  } finally {
    await browser.close();
  }
}

(async () => {
  await run({ deferred: false, attack: false });
  await run({ deferred: true, attack: true });
  await fastForwardArrival();
})().catch(error => { console.error(error); process.exitCode = 1; });
