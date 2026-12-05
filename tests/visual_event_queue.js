'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('./visual_common');

const EVENT_IDS = ['general_ceremony', 'envoy_visit', 'anti_corruption'];
const EVENT_NAMES = ['拜将大典', '使者来访', '整肃吏治'];
const TURN_BUTTON = '#btnTurn';
const FAST_FORWARD_BUTTON = '#btnFastForward';

async function eventState(page) {
  return page.evaluate(({ ids, names }) => ({
    turn: G.turn,
    pending: G._pendingEvent?.def.id ?? null,
    title: document.getElementById('eventModal').style.display === 'flex'
      ? document.getElementById('eventModalTitle').textContent : null,
    queued: G._eventQueue.map(event => event.def.id),
    cooldowns: ids.map(id => G._eventCooldown[id] ?? null),
    choices: names.map(name => G.logs.filter(({ msg }) => msg.includes(`${name}——`)).length),
  }), { ids: EVENT_IDS, names: EVENT_NAMES });
}

async function clickNow(page, locator) {
  const box = await locator.boundingBox();
  assert.ok(box, 'expected a visible button');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

async function runCase(label) {
  const { browser, page, consoleCollector } = await launchGame('event-queue');
  try {
    await start214ShuViaClicks(page);
    if (label === 'fast-forward') await page.getByText('统计', { exact: true }).click();
    await page.evaluate(() => {
      let seed = 15;
      Math.random = () => {
        seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    });
    const turnButton = page.locator(TURN_BUTTON);
    const choices = page.locator('#eventModalBody [onclick^="resolveEventChoice"]');
    await turnButton.click();
    await page.waitForFunction(() => !document.getElementById('btnTurn').disabled);

    const initial = await eventState(page);
    assert.equal(initial.turn, 2);
    assert.equal(initial.pending, EVENT_IDS[0]);
    assert.deepEqual(initial.queued, EVENT_IDS.slice(1));

    // Freeze game time so pointer input always lands before the 120 ms callback.
    await page.clock.install({ time: new Date('2026-12-05T12:00:00Z') });
    await page.clock.pauseAt(new Date('2026-12-05T12:00:01Z'));
    await clickNow(page, choices.filter({ hasText: '暂缓册封' }));
    if (label === 'rapid') await clickNow(page, turnButton);
    if (label === 'fast-forward') await clickNow(page, page.locator(FAST_FORWARD_BUTTON));
    const beforeCallback = await eventState(page);
    assert.equal(beforeCallback.turn, 2);
    assert.equal(beforeCallback.pending, label === 'slow' ? null : EVENT_IDS[1]);
    if (beforeCallback.pending) assert.ok(beforeCallback.title.includes(EVENT_NAMES[1]));
    await page.clock.runFor(150);

    const afterCallback = await eventState(page);
    const shown = [initial.pending];
    for (let state = afterCallback; state.pending; state = await eventState(page)) {
      assert.equal(state.turn, 2);
      assert.ok(state.title.includes(EVENT_NAMES[EVENT_IDS.indexOf(state.pending)]));
      shown.push(state.pending);
      assert.ok(shown.length <= EVENT_IDS.length, 'event shown more than once');
      // The modal blocks the pointer, but the advance button remains keyboard reachable.
      await turnButton.press('Enter');
      assert.equal((await eventState(page)).pending, state.pending);
      await clickNow(page, choices.first());
      await page.clock.runFor(150);
    }

    const settled = await eventState(page);
    console.log(`[event-queue:${label}] ${JSON.stringify({ beforeCallback, afterCallback, shown, settled })}`);
    assert.deepEqual(shown, EVENT_IDS);
    assert.deepEqual(settled.choices, [1, 1, 1]);
    assert.deepEqual(settled.cooldowns, [18, 12, 18]);
    assert.equal(settled.turn, 2);
    assert.equal(settled.pending, null);
    assert.deepEqual(settled.queued, []);
    await clickNow(page, turnButton);
    await page.clock.runFor(300);
    assert.equal((await eventState(page)).turn, 3);
    console.log(`[event-queue:${label}] advanced to turn 3 after settling all choices`);
    // The game also runs with fallback fonts when Google Fonts is unreachable.
    const errors = consoleCollector.issues.filter(issue =>
      issue !== '[console.error] Failed to load resource: net::ERR_NAME_NOT_RESOLVED');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

async function runCleanFastForward() {
  const { browser, page } = await launchGame('event-queue');
  try {
    await start214ShuViaClicks(page);
    await page.getByText('统计', { exact: true }).click();
    await page.locator(FAST_FORWARD_BUTTON).click();
    await page.waitForFunction(() => G.turn === 6 && !document.getElementById('btnFastForward').disabled);
    const state = await eventState(page);
    assert.equal(state.pending, null);
    assert.deepEqual(state.queued, []);
    console.log('[event-queue:clean-fast-forward] advanced from turn 1 to turn 6 with no pending events');
  } finally {
    await browser.close();
  }
}

async function main() {
  await runCase('slow');
  await runCase('rapid');
  await runCase('fast-forward');
  await runCleanFastForward();
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
