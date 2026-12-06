'use strict';

const assert = require('node:assert/strict');
const { prepare } = require('../../player_event_matrix');
const { launchGame } = require('../../visual_common');

const cases = [
  { index: 0, intimacy: -40, delta: [5, -10], gold: 0, relation: 0, preview: /甘宁忠\+5.*凌统忠-10/ },
  { index: 1, intimacy: -40, delta: [-10, 5], gold: 0, relation: 0, preview: /凌统忠\+5.*甘宁忠-10/ },
  { index: 2, intimacy: -50, delta: [2, 2], gold: -100, relation: 10, preview: /金-100.*亲密\+10.*各忠\+2/ },
  { index: 2, intimacy: -51, delta: [1, 1], gold: -100, relation: 5, preview: /积怨太深效果减半/ },
];

async function checkConflict(test) {
  const { browser, page } = await launchGame('../../audit/full/personnel-conflict-browser');
  try {
    await page.locator('#titleScreen .primary').click();
    await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
    await page.locator('[onclick="startAs(\'wu\',\'214\')"]').click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();

    await page.evaluate(intimacy => {
      setIntimacy('甘宁', '凌统', intimacy);
      G.genLoyalty['甘宁'] = 70;
      G.genLoyalty['凌统'] = 75;
      G.loyaltyAccum['甘宁'] = 70;
      G.loyaltyAccum['凌统'] = 75;
    }, test.intimacy);
    await page.evaluate(prepare, { id: 'gen_conflict', choiceIndex: test.index });
    assert.deepEqual(await page.evaluate(() => {
      const { genA, genB, intimacy } = G._pendingEvent.ctx;
      return { genA, genB, intimacy };
    }), { genA: '甘宁', genB: '凌统', intimacy: test.intimacy });

    const readState = () => page.evaluate(() => ({
      gold: G.factions.wu.res.gold,
      intimacy: getIntimacy('甘宁', '凌统'),
      loyalty: [G.genLoyalty['甘宁'], G.genLoyalty['凌统']],
      accumulation: [G.loyaltyAccum['甘宁'], G.loyaltyAccum['凌统']],
      turn: G.turn,
    }));
    const before = await readState();
    const choice = page.locator(`#eventModal [onclick="resolveEventChoice(${test.index})"]`);
    const preview = (await choice.innerText()).trim().replace(/\s+/g, ' ');
    assert.match(preview, test.preview);
    if (test.intimacy === -50) assert.doesNotMatch(preview, /积怨太深效果减半/);
    await choice.click();

    const after = await readState();
    const loyalty = before.loyalty.map((value, index) => value + test.delta[index]);
    assert.deepEqual(after, {
      gold: before.gold + test.gold,
      intimacy: before.intimacy + test.relation,
      loyalty,
      accumulation: loyalty,
      turn: before.turn,
    });
    return { preview, before, after };
  } finally {
    await browser.close();
  }
}

(async () => {
  const outcomes = [];
  for (const test of cases) outcomes.push(await checkConflict(test));
  console.log(JSON.stringify({ conflict: outcomes }));
})().catch(error => { console.error(error); process.exitCode = 1; });
