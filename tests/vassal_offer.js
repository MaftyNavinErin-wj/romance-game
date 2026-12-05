'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

async function receiveOffer(page) {
  await page.locator('#titleScreen .primary').click();
  await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
  await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
  await page.evaluate(() => { if (document.getElementById('tutOverlay')) closeTutorial(); });

  return page.evaluate(async () => {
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
      return offer;
    } finally {
      runAI = originalAI;
    }
  });
}

async function relations(page) {
  return page.evaluate(() => ['wu-wei', 'wei-wu'].map(pair => {
    const { status, rel, suzerain } = G.diplo[pair];
    return { status, rel, suzerain: suzerain ?? null, cooldown: G['_diploCD_' + pair.replace('-', '_')] ?? 0 };
  }));
}

async function checkAnswer(accept) {
  const { browser, page, consoleCollector } = await launchGame('vassal_offer');
  try {
    const offer = await receiveOffer(page);
    assert.deepEqual(offer, { vassal: 'wu', suzerain: 'wei', type: 'aiSubmit' });
    const modal = page.locator('#genericModal');
    const answer = modal.getByRole('button', { name: accept ? '纳为附庸' : '拒绝', exact: true });
    await answer.waitFor({ timeout: 4000 });
    const eventModal = page.locator('#eventModal');
    while (await eventModal.isVisible()) {
      await eventModal.locator('[onclick^="resolveEventChoice"]').first().click();
      await page.waitForFunction(() => !G._pendingEvent || !document.getElementById('eventModal').checkVisibility());
    }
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
    assert.deepEqual(consoleCollector.issues.filter(issue => !issue.includes('net::')), []);
    console.log(accept ? '接受' : '拒绝', before, after);
  } finally {
    await browser.close();
  }
}

async function main() {
  await checkAnswer(true);
  await checkAnswer(false);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
