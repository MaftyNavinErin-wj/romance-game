'use strict';

const assert = require('node:assert/strict');
const { launchGame, saveSlot, reopenSlot } = require('./visual_common');

async function receiveOffer(page, saveBeforeShow) {
  await page.locator('#titleScreen .primary').click();
  await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
  await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
  await page.evaluate(() => { if (document.getElementById('tutOverlay')) closeTutorial(); });

  return page.evaluate(async saveBeforeShow => {
    const originalAI = runAI;
    let offer;
    runAI = async () => {
      for (const pair of ['wu-wei', 'wei-wu']) {
        Object.assign(G.diplo[pair], { status: 'neutral', rel: 60 });
      }
      for (const faction of getScenarioFactions()) {
        if (faction !== 'wu') G[`_diploCD_wu_${faction}`] = faction === 'wei' ? 0 : 10;
      }
      const originalPower = powerIndex;
      const originalRandom = Math.random;
      try {
        powerIndex = fid => fid === 'wu' ? 1 : 100;
        Math.random = () => 0;
        aiDoDiplo('wu');
        offer = _pendingVassalOffer;
      } finally {
        powerIndex = originalPower;
        Math.random = originalRandom;
      }
    };
    try {
      await nextTurn();
      if (saveBeforeShow) {
        if (document.querySelector('#genericModal [data-vassal-answers]')) throw new Error('Offer already visible');
        if (!await saveToSlot(1)) throw new Error('Could not save scheduled offer');
      }
      return offer;
    } finally {
      runAI = originalAI;
    }
  }, saveBeforeShow);
}

async function relations(page) {
  return page.evaluate(() => ['wu-wei', 'wei-wu'].map(pair => {
    const { status, rel, suzerain } = G.diplo[pair];
    return { status, rel, suzerain: suzerain ?? null, cooldown: G['_diploCD_' + pair.replace('-', '_')] ?? 0 };
  }));
}

async function queuedEvents(page) {
  return page.evaluate(() => ({
    turn: G.turn, active: G._pendingEvent?.def.id ?? null,
    queue: (G._eventQueue || []).map(event => event.def.id),
  }));
}

async function checkAnswer(accept, saveAt) {
  const { browser, page: first, consoleCollector } = await launchGame('vassal_offer');
  let page = first;
  try {
    const offer = await receiveOffer(page, saveAt === 'before');
    assert.deepEqual(offer, { vassal: 'wu', suzerain: 'wei', type: 'aiSubmit' });
    if (saveAt) {
      if (saveAt === 'after') {
        await page.locator('#genericModal button[value=accept]').waitFor();
        await saveSlot(page, 1);
      }
      const events = await queuedEvents(page);
      assert.ok(events.active, 'Expected a player event awaiting a decision in the same turn');
      page = await reopenSlot(page, 1);
      assert.deepEqual(await queuedEvents(page), events);
    }
    const modal = page.locator('#genericModal');
    const answer = modal.getByRole('button', { name: accept ? '纳为附庸' : '拒绝', exact: true });
    await answer.waitFor({ timeout: 4000 });
    const eventModal = page.locator('#eventModal');
    while (await page.evaluate(() => !!G._pendingEvent || G._eventQueue.length > 0)) {
      await eventModal.waitFor();
      const pending = await page.evaluate(() => G._pendingEvent.def.id);
      await eventModal.locator('[onclick^="resolveEventChoice"]').first().click();
      await page.waitForFunction(id => G._pendingEvent?.def.id !== id, pending);
    }
    await page.locator('#btnTurn').press('Enter');
    assert.equal(await page.evaluate(() => G.turn), 2);
    const before = await relations(page);
    assert.ok(before.every(rel => rel.status === 'neutral' && rel.suzerain === null));
    const originalButton = await answer.elementHandle();
    await answer.click();
    await modal.waitFor({ state: 'hidden' });
    const after = await relations(page);
    assert.deepEqual(after, before.map(rel => ({
      status: accept ? 'vassal' : 'neutral',
      rel: rel.rel + (accept ? 10 : -10),
      suzerain: accept ? 'wei' : null,
      cooldown: accept ? 10 : rel.cooldown,
    })));
    // A second click on the original DOM node must not apply the same decision twice.
    await originalButton.evaluate(button => button.click());
    assert.deepEqual(await relations(page), after);
    if (saveAt) {
      await saveSlot(page, 2);
      page = await reopenSlot(page, 2);
      assert.equal(await page.locator('#genericModal').isVisible(), false);
      assert.deepEqual(await relations(page), after);
      await page.getByRole('button', { name: /推进一旬/ }).first().click();
      await page.waitForFunction(() => G.turn === 3);
    }
    assert.deepEqual(consoleCollector.issues.filter(issue => !issue.includes('net::')), []);
    console.log(saveAt || 'unsaved', accept ? '接受' : '拒绝', before, after);
  } finally {
    await browser.close();
  }
}

async function main() {
  if (process.argv[2]) return checkAnswer(process.argv[2] === 'before', process.argv[2]);
  await checkAnswer(true);
  await checkAnswer(false);
  await checkAnswer(true, 'before');
  await checkAnswer(false, 'after');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
