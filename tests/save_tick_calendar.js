'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

async function start(page, scenario, faction) {
  await page.locator('#titleScreen .primary').click();
  const card = page.locator(`[onclick="onScenarioSelect('${scenario}')"]`);
  if (scenario === '214') {
    const text = await card.innerText();
    assert.match(text, /55城/);
    assert.match(text, /104位在仕武将（名册130人）/);
  }
  await card.click();
  await page.locator(`[onclick="startAs('${faction}','${scenario}')"]`).click();
  await page.evaluate(() => { if (document.getElementById('tutOverlay')) closeTutorial(); });
}

async function checkDebutAndCalendar(page, scenario) {
  const firstYear = scenario === '190' ? '初平元年' : '建安十九年';
  const nextYear = scenario === '190' ? '公元191年' : '建安二十年';
  const date = page.locator('#turnDisp');
  assert.equal(await date.textContent(), `${firstYear} · 第1旬`);
  const result = await page.evaluate(async () => {
    // Use the real configured debut queue for each scenario.
    const candidates = G.genPendingPool.filter(person => person.minTurn === 37);
    const observed = candidates.map(person => [person.name, _scenarioMaterialized.initialMerit[person.name]]);
    await fastForwardTurns(36);
    const saved = await saveToSlot(4);
    return {
      turn: G.turn,
      saved,
      saveYear: (await _getSaveSlots()).find(slot => slot.idx === 4).yearStr,
      configured: observed,
      runtimeMerit: observed.map(([name]) => G.genMerit[name]),
      fastLog: G.logs[0].msg,
    };
  });
  assert.equal(result.turn, 37);
  assert.equal(result.saved, true);
  assert.equal(result.saveYear, nextYear);
  assert.equal(await date.textContent(), `${nextYear} · 第37旬`);
  assert.equal(result.fastLog, '⏩ 快进 36 旬完成（第37旬）');
  assert.ok(result.configured.length);
  assert.deepEqual(result.runtimeMerit, result.configured.map(([, merit]) => merit ?? 10));
  if (scenario === '190') {
    const index = result.configured.findIndex(([name]) => name === '荀彧');
    assert.equal(result.runtimeMerit[index], 0);
  }
  console.log(`${scenario} 首旬 ${firstYear}，第37旬及槽位 ${nextYear}；出仕功绩 ${JSON.stringify(result.configured)} → ${result.runtimeMerit}`);
}

async function checkSalarySave(page) {
  const result = await page.evaluate(async () => {
    const state = () => ({
      ratio: G.factions.wei._salaryDebt,
      turns: G.factions.wei._salaryDebtTurns,
      loyalty: calcLoyaltyDelta('夏侯惇', 'wei').items.find(item => item.label.includes('欠饷')) ?? null,
    });
    G.factions.wei.res.gold = 0;
    processUnitSalary();
    const debt = state();
    const debtSaved = await saveToSlot(1);
    G.factions.wei.res.gold = 10000;
    processUnitSalary();
    const paid = state();
    const paidSaved = await saveToSlot(2);
    const debtLoaded = await loadFromSlot(1);
    const debtAfter = state();
    const paidLoaded = await loadFromSlot(2);
    return { debt, paid, debtSaved, paidSaved, debtLoaded, debtAfter, paidLoaded, paidAfter: state() };
  });
  assert.ok(result.debtSaved && result.paidSaved && result.debtLoaded && result.paidLoaded);
  assert.deepEqual(result.debt, { ratio: 1, turns: 1, loyalty: { label: '欠饷（100%×1）', val: -1 } });
  assert.deepEqual(result.paid, { ratio: 0, turns: 0, loyalty: null });
  assert.deepEqual(result.debtAfter, result.debt);
  assert.deepEqual(result.paidAfter, result.paid);
  console.log('欠饷 100%/1 旬时夏侯惇忠诚 −1，足额发饷后 0%/0 旬，两种状态均从槽位完整读回。');
}

async function checkBlockedFastForward(page) {
  await page.getByText('统计', { exact: true }).click();
  await page.locator('#btnTurn').click();
  await page.locator('#eventModal').waitFor();
  const read = () => page.evaluate(() => ({ turn: G.turn, pending: G._pendingEvent?.def.id, snapshots: _statsHistory.length }));
  const before = await read();
  await page.waitForFunction(() => !document.getElementById('btnTurn').disabled);
  await page.locator('#btnFastForward').press('Enter');
  await page.waitForFunction(() => G.logs[0]?.msg.includes('实际推进 0/5 旬'));
  assert.deepEqual(await read(), before);
  console.log(`键盘触发快进时停在第 ${before.turn} 旬（${before.pending} 待选），日志记实际推进 0/5 旬。`);
}

async function checkInterruptedFastForward(page) {
  const result = await page.evaluate(async () => {
    const advance = nextTurn;
    nextTurn = async () => {
      await advance();
      _marchAnimating = true;
    };
    try {
      await fastForwardTurns(5);
      return { turn: G.turn, log: G.logs[0].msg };
    } finally {
      nextTurn = advance;
      _marchAnimating = false;
    }
  });
  assert.deepEqual(result, { turn: 2, log: '⏩ 快进中断：实际推进 1/5 旬（第2旬）' });
  console.log('受控行军锁在第一旬后阻止继续快进，日志记实际推进 1/5 旬。');
}

async function main() {
  const { browser, context, page: first } = await launchGame('save_tick_calendar');
  const url = first.url();
  async function fresh() {
    const page = await context.newPage();
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    return page;
  }
  try {
    await start(first, '190', 'caocao');
    await checkDebutAndCalendar(first, '190');
    const wei = await fresh();
    await start(wei, '214', 'wei');
    await checkSalarySave(wei);
    const census = await fresh();
    await start(census, '214', 'shu');
    await checkDebutAndCalendar(census, '214');
    const blocked = await fresh();
    await start(blocked, '214', 'shu');
    await checkBlockedFastForward(blocked);
    const interrupted = await fresh();
    await start(interrupted, '190', 'caocao');
    await checkInterruptedFastForward(interrupted);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
