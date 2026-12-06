'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { launchGame, reopenSlot } = require('../visual_common');

async function withGame(scenario, faction, exercise) {
  const { browser, page } = await launchGame('rules-decisions');
  try {
    page.setDefaultTimeout(8000);
    await page.locator('#titleScreen .primary').click();
    await page.locator(`[onclick="onScenarioSelect('${scenario}')"]`).click();
    await page.locator(`[onclick="startAs('${faction}','${scenario}')"]`).click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
    await exercise(page);
  } finally {
    await browser.close();
  }
}

async function readTurn(page) {
  return page.evaluate(() => G.turn);
}

async function pressTurnViaTabs(page) {
  const before = await page.evaluate(() => {
    const el = document.activeElement;
    return el.id || el.className || el.tagName;
  });
  for (let steps = 0; steps <= 150; steps++) {
    if (await page.evaluate(() => document.activeElement.id === 'btnTurn')) {
      console.log(`键盘焦点从 ${before} 经 ${steps} 次 Shift+Tab 到推进一旬，再按 Enter`);
      await page.keyboard.press('Enter');
      return;
    }
    await page.keyboard.press('Shift+Tab');
  }
  assert.fail(`键盘焦点从 ${before} 出发，150 次 Shift+Tab 内未抵达推进一旬`);
}

async function trySave(page, slot) {
  return page.evaluate(async slot => {
    // 某些全屏窗覆盖存档面板，同样检查存档面板最终调用的 saveToSlot。
    if (!await saveToSlot(slot)) return null;
    const value = (await _store.get(SAVE_KEY_PREFIX + slot))?.value;
    return value ? JSON.parse(value) : null;
  }, slot);
}

async function openCeremony(page) {
  await page.locator('#btnTurn').click();
  await page.locator('#eventModal').getByText('册封五大将军').click();
  await page.locator('#ceremonyModal').waitFor();
  await page.waitForFunction(() => !document.getElementById('btnTurn').disabled);
  assert.equal(await readTurn(page), 2);
}

test('190 曹操：拜将选满五人后在本旬结算并解锁下一旬', async () => {
  await withGame('190', 'caocao', async page => {
    await openCeremony(page);
    const candidates = page.locator('.crm-cb');
    const confirm = page.locator('#crm-confirm');
    const names = (await candidates.evaluateAll(inputs => inputs.map(input => input.value))).slice(0, 5);
    assert.equal(await confirm.isDisabled(), true);
    const before = await page.evaluate(names => names.map(name => G.genLoyalty[name]), names);
    for (let i = 0; i < names.length; i++) await candidates.nth(i).check();
    assert.equal(await confirm.isEnabled(), true);
    await confirm.click();
    assert.equal(await page.locator('#ceremonyModal').isVisible(), false);
    const after = await page.evaluate(names => ({
      loyalty: names.map(name => G.genLoyalty[name]),
      fired: G._eventFired.general_ceremony,
      records: G.logs.filter(({ msg }) => msg.includes('受封，全军振奋')).length,
    }), names);
    assert.deepEqual(after, { loyalty: before.map(value => Math.min(100, value + 10)), fired: 2, records: 1 });
    await page.locator('#btnTurn').click();
    await page.waitForFunction(() => G.turn === 3);
  });
});

test('190 曹操：未确认册封时键盘推进停在原旬', async () => {
  await withGame('190', 'caocao', async page => {
    await openCeremony(page);
    await page.locator('.crm-cb').first().check();
    await pressTurnViaTabs(page);
    assert.equal(await readTurn(page), 2);
  });
});

test('190 曹操：册封过程中允许存档时读回仍有已勾选人选', async () => {
  await withGame('190', 'caocao', async page => {
    const normalSlot = await trySave(page, 2);
    assert.ok(normalSlot, 'The ordinary save must be written');
    assert.equal(normalSlot._pendingCeremony, undefined);

    await openCeremony(page);
    const candidates = page.locator('.crm-cb');
    const names = (await candidates.evaluateAll(inputs => inputs.map(input => input.value))).slice(0, 5);
    await candidates.first().check();
    await candidates.nth(1).check();
    await candidates.nth(1).uncheck();
    const slot = await trySave(page, 1);
    assert.ok(slot, 'An open ceremony must still allow saving');
    assert.deepEqual(slot._pendingCeremony.picked, [names[0]]);
    const loaded = await reopenSlot(page, 1);
    const observed = {
      turn: await readTurn(loaded),
      picker: await loaded.locator('#ceremonyModal').isVisible(),
      selected: await loaded.locator('.crm-cb:checked').evaluateAll(inputs => inputs.map(input => input.value)),
    };
    assert.deepEqual(observed, { turn: 2, picker: true, selected: [names[0]] });
    const confirm = loaded.locator('#crm-confirm');
    assert.equal(await confirm.isDisabled(), true);
    const before = await loaded.evaluate(names => names.map(name => G.genLoyalty[name]), names);
    for (let i = 1; i < names.length; i++) await loaded.locator('.crm-cb').nth(i).check();
    assert.equal(await confirm.isEnabled(), true);
    await confirm.click();
    assert.equal(await loaded.locator('#ceremonyModal').isVisible(), false);
    const readCeremonyResult = page => page.evaluate(names => ({
      loyalty: names.map(name => G.genLoyalty[name]),
      fired: G._eventFired.general_ceremony,
      records: G.logs.filter(({ msg }) => msg.includes('受封，全军振奋')).length,
    }), names);
    const result = { loyalty: before.map(value => Math.min(100, value + 10)), fired: 2, records: 1 };
    assert.deepEqual(await readCeremonyResult(loaded), result);
    const finished = await trySave(loaded, 3);
    assert.ok(finished);
    assert.equal(finished._pendingCeremony, undefined);
    const reopened = await reopenSlot(loaded, 3);
    assert.equal(await reopened.locator('#ceremonyModal').isVisible(), false);
    assert.deepEqual(await readCeremonyResult(reopened), result);

    const oldGame = await reopenSlot(reopened, 2);
    assert.equal(await readTurn(oldGame), 1);
    assert.equal(await oldGame.locator('#ceremonyModal').isVisible(), false);
  });
});

async function schedulePrisoner(page) {
  const queued = await page.evaluate(() => {
    const result = resolvePrisoners(['赵云'], 'wei', true);
    closeBattleModal();
    return result;
  });
  assert.deepEqual(queued, [{ name: '赵云', action: 'pending' }]);
}

test('214 魏：战报关闭后存槽读回，待处置的赵云应可释放', async () => {
  await withGame('214', 'wei', async page => {
    // 冻结战报尾端的 200 ms 定时器，保留在处置窗出现前打开存档面板的玩家入口。
    await page.clock.install({ time: new Date('2026-12-05T12:00:00Z') });
    await page.clock.pauseAt(new Date('2026-12-05T12:00:01Z'));
    await schedulePrisoner(page);
    assert.equal(await page.locator('#prisonerModal').isVisible(), false);
    await page.locator('button[title="存档/读档"]').click();
    await page.clock.runFor(32);
    const row = page.locator('.save-slot[data-slot="2"]');
    await row.click();
    await page.locator('#spBtnAction').click();
    await row.locator('.slot-fac').waitFor();
    const slot = await page.evaluate(async () => JSON.parse((await _store.get(SAVE_KEY_PREFIX + 2)).value));
    assert.deepEqual(slot._pendingPrisoners, [{ name: '赵云', capturerFid: 'wei' }]);
    await page.locator('#saveOverlay button[onclick="closeSaveLoadPanel()"]').click();
    await page.clock.runFor(500);
    const release = page.locator('#prisonerModal button[onclick*="release"]');
    assert.equal(await release.isVisible(), true);
    await release.click();
    assert.deepEqual(await page.evaluate(() => G._pendingPrisoners), []);
    await page.clock.resume();
    const loaded = await reopenSlot(page, 2);
    const restoredQueue = await loaded.evaluate(() => G._pendingPrisoners);
    assert.deepEqual(restoredQueue, slot._pendingPrisoners);
    const restored = loaded.locator('#prisonerModal button[onclick*="release"]');
    assert.equal(await restored.isVisible(), true, '档案里的赵云仍在队列，恢复后应当可释放');
    await restored.click();
    assert.deepEqual(await loaded.evaluate(() => G._pendingPrisoners), []);
  });
});

test('214 魏：读档后按队列顺序各释放一次，空队列不弹窗', async () => {
  await withGame('214', 'wei', async page => {
    const names = ['赵云', '张飞'];
    const before = await page.evaluate(names => {
      const ruler = getFactionRuler('wei');
      resolvePrisoners(names, 'wei', true);
      return names.map(name => getIntimacy(name, ruler));
    }, names);
    const slot = await trySave(page, 2);
    assert.deepEqual(slot._pendingPrisoners.map(prisoner => prisoner.name), names);
    const loaded = await reopenSlot(page, 2);
    const modal = loaded.locator('#prisonerModal');
    const release = modal.locator('button[onclick*="release"]');
    assert.match(await modal.innerText(), /赵云/);
    const oldRelease = await release.elementHandle();
    await release.click();
    assert.deepEqual(await loaded.evaluate(() => G._pendingPrisoners.map(prisoner => prisoner.name)), ['张飞']);
    await modal.getByText('张飞', { exact: true }).waitFor();
    await oldRelease.evaluate(button => button.click());
    assert.deepEqual(await loaded.evaluate(() => G._pendingPrisoners.map(prisoner => prisoner.name)), ['张飞']);
    await release.click();
    const after = await loaded.evaluate(names => ({
      queue: G._pendingPrisoners,
      intimacy: names.map(name => getIntimacy(name, getFactionRuler('wei'))),
    }), names);
    assert.deepEqual(after, { queue: [], intimacy: before.map(value => Math.min(100, value + 25)) });
    await trySave(loaded, 3);
    const empty = await reopenSlot(loaded, 3);
    assert.equal(await empty.locator('#prisonerModal').isVisible(), false);
    await empty.evaluate(() => delete G._pendingPrisoners);
    await trySave(empty, 4);
    const legacy = await reopenSlot(empty, 4);
    assert.equal(await legacy.locator('#prisonerModal').isVisible(), false);
  });
});

test('214 魏：俘虏处置期间键盘推进停在原旬', async () => {
  await withGame('214', 'wei', async page => {
    await schedulePrisoner(page);
    await page.locator('#prisonerModal').waitFor();
    await pressTurnViaTabs(page);
    assert.equal(await readTurn(page), 1);
    await page.locator('#prisonerModal button[onclick*="release"]').click();
    await page.locator('#prisonerModal').waitFor({ state: 'hidden' });
    await page.locator('#btnTurn').click();
    await page.waitForFunction(() => G.turn === 2);
  });
});

test('214 魏：俘虏待处置时不能启动快进，处置后可快进', async () => {
  await withGame('214', 'wei', async page => {
    await schedulePrisoner(page);
    await page.locator('#prisonerModal').waitFor();
    await page.evaluate(() => fastForwardTurns(1));
    assert.equal(await readTurn(page), 1);
    await page.locator('#prisonerModal button[onclick*="release"]').click();
    const result = await page.evaluate(async () => {
      const originalRunAI = runAI;
      const originalResolve = autoResolvePendingBattle;
      let queued = false;
      let resolved = 0;
      runAI = async () => {
        await originalRunAI();
        if (queued) return;
        const player = G.units.find(unit => unit.fac === 'wei');
        const enemy = G.units.find(unit => unit.fac === 'shu');
        _pendingBattleConfirms.push({ playerSide: [player], enemySide: [enemy], nodeLabel: '快进回归测试' });
        queued = true;
      };
      autoResolvePendingBattle = confirmation => {
        if (confirmation.nodeLabel === '快进回归测试') resolved++;
        return originalResolve(confirmation);
      };
      try {
        await fastForwardTurns(2);
        return { turn: G.turn, resolved, pending: _pendingBattleConfirms.length };
      } finally {
        runAI = originalRunAI;
        autoResolvePendingBattle = originalResolve;
      }
    });
    assert.deepEqual(result, { turn: 3, resolved: 1, pending: 0 });
  });
});

test('214 魏：战前确认期间键盘推进停在原旬', async () => {
  await withGame('214', 'wei', async page => {
    await page.evaluate(() => {
      const player = G.units.find(unit => unit.fac === 'wei');
      const enemy = G.units.find(unit => unit.fac === 'shu');
      player.squads.forEach(squad => { squad.troops = 20; });
      _pendingBattleConfirms.push({ playerSide: [player], enemySide: [enemy], nodeLabel: '回归测试' });
      const originalRandom = Math.random;
      try {
        Math.random = () => 0.01; // select a successful retreat for the post-decision turn check
        _showNextBattleConfirm();
      } finally { Math.random = originalRandom; }
    });
    await page.locator('#battleConfirmModal').waitFor();
    await pressTurnViaTabs(page);
    assert.equal(await readTurn(page), 1);
    await page.locator('#battleConfirmModal').getByRole('button', { name: /撤退/ }).click();
    await page.locator('#battleConfirmModal').waitFor({ state: 'hidden' });
    await page.locator('#btnTurn').click();
    await page.waitForFunction(() => G.turn === 2);
  });
});

test('214 魏：抵达上庸未选攻或围时，若允许保存则读回应保留二选一', async () => {
  await withGame('214', 'wei', async page => {
    const unitId = await page.evaluate(async () => {
      const unit = G.units.find(unit => unit.fac === 'wei');
      const { q, r } = CITY_MAP.shangyong;
      const adjacent = hexNeighbors(q, r).find(({ col, row }) => !isWaterHex(col, row));
      Object.assign(unit, { hq: adjacent.col, hr: adjacent.row, status: 'halt' });
      G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
      await _execInstantMarch(unit, [{ col: q, row: r }], 1, [], false);
      return unit.id;
    });
    const modal = page.locator('#siegeArrivalModal');
    await modal.getByText('围而不攻').waitFor();
    const slot = await trySave(page, 3);
    if (!slot) return; // 可以沿用战前确认的存档闸门。
    assert.equal(slot.units.find(unit => unit.id === unitId).siegeTarget, 'shangyong');
    const loaded = await reopenSlot(page, 3);
    const labels = await loaded.locator('#siegeArrivalModal:visible button').allTextContents();
    assert.deepEqual(labels.map(label => label.trim()), ['⚔ 直接攻城', '🏰 围而不攻']);
  });
});
