'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r14-diplomacy-revalidation');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    page.setDefaultTimeout(6000);
    await start214ShuViaClicks(page);
    const dip = () => page.locator('.tab[onclick="switchTab(\'dip\')"]').click();
    const button = action => page.locator(`button[onclick="${action}"]`);
    const read = () => page.evaluate(() => ({
      turn: G.turn,
      gold: G.factions.shu.res.gold,
      holder: getSuzerain('wu'),
      status: ['shu-wu', 'wu-shu', 'wei-wu', 'wu-wei'].map(key => {
        const d = G.diplo[key];
        return [d.status, d.rel, d.suzerain ?? null, d._brokenAllyTurn ?? null, Boolean(d._actedThisTurn)];
      }),
      visible: [['shu', 'wu'], ['wu', 'shu'], ['wei', 'wu'], ['wu', 'wei']]
        .map(([viewer, target]) => canSeeFactionData(viewer, target)),
    }));
    await page.evaluate(() => {
      window.stagePair = (a, b, status, rel, suzerain) => {
        for (const k of [a + '-' + b, b + '-' + a]) G.diplo[k] = { status, rel, suzerain };
      };
      stagePair('shu', 'wu', 'neutral', 75);
      stagePair('wei', 'wu', 'neutral', 50);
      G.factions.shu.res.gold = 500;
      G.reputation.shu = 90;
      Math.random = () => 0;
    });
    await dip();
    const oldWar = await button("diploWar('wu')").elementHandle();
    const oldAlly = await button("diploAlly('wu')").elementHandle();
    await button("diploAlly('wu')").click();
    const allied = await read();
    assert.equal(allied.gold, 0);
    assert.deepEqual(allied.status.slice(0, 2), [
      ['ally', 75, null, null, true], ['ally', 75, null, null, false],
    ]);
    assert.deepEqual(allied.visible, [true, true, false, false]);
    await oldWar.evaluate(el => el.click());
    await oldAlly.evaluate(el => el.click());
    assert.deepEqual(await read(), allied);

    // Replay previous commands after a new turn has cleared the action flag.
    // Current ally status must still reject the old war/proposal commands.
    await page.evaluate(() => {
      G.turn++;
      delete G.diplo['shu-wu']._actedThisTurn;
      G.factions.shu.res.gold = 500;
      renderRight();
    });
    const freshAlliance = await read();
    await oldWar.evaluate(el => el.click());
    await oldAlly.evaluate(el => el.click());
    assert.deepEqual(await read(), freshAlliance);
    const aiReplay = await page.evaluate(() => {
      const cmds = ['declare_war', 'propose_alliance', 'diplo_armistice',
        'diplo_submit_vassal', 'diplo_demand_vassal'].map(type => ({ type, target: 'shu' }));
      const { executed, skipped } = executeClaudeActions('wu', cmds);
      return [executed, skipped];
    });
    assert.deepEqual(aiReplay, [0, 5]);
    assert.deepEqual(await read(), freshAlliance);

    const oldBreak = await button("diploBreakAlliance('wu')").elementHandle();
    await button("diploBreakAlliance('wu')").click();
    const broken = await read();
    assert.deepEqual(broken.status.slice(0, 2), [
      ['neutral', 55, null, broken.turn, true], ['neutral', 55, null, broken.turn, false],
    ]);
    assert.deepEqual(broken.visible, [false, false, false, false]);
    await oldBreak.evaluate(el => el.click());
    assert.deepEqual(await read(), broken);

    await page.evaluate(() => {
      stagePair('shu', 'wu', 'vassal', 60, 'shu');
      renderRight();
    });
    assert.deepEqual((await read()).visible, [true, false, false, false]);
    const release = button("playerReleaseVassal('shu', 'wu')");
    const oldRelease = await release.elementHandle();
    await release.click();
    const free = await read();
    assert.equal(free.holder, null);
    assert.deepEqual(free.status.slice(0, 2), [
      ['neutral', 65, null, null, false], ['neutral', 65, null, null, false],
    ]);
    assert.deepEqual(free.visible, [false, false, false, false]);

    const submission = await page.evaluate(() => executeClaudeActions('wu', [
      { type: 'diplo_submit_vassal', target: 'wei' },
      { type: 'diplo_submit_vassal', target: 'shu' },
    ]).executed);
    assert.equal(submission, 1);
    const newLord = await read();
    assert.equal(newLord.holder, 'wei');
    assert.deepEqual(newLord.status, [
      ['neutral', 65, null, null, false], ['neutral', 65, null, null, false],
      ['vassal', 60, 'wei', null, false], ['vassal', 60, 'wei', null, false],
    ]);
    assert.deepEqual(newLord.visible, [false, false, true, false]);
    await oldRelease.evaluate(el => el.click());
    const oldLordOrders = await page.evaluate(() => {
      const cmds = ['diplo_release_vassal', 'diplo_demand_vassal', 'diplo_submit_vassal']
        .map(type => ({ type, target: 'wu' }));
      return executeClaudeActions('shu', cmds).executed;
    });
    assert.equal(oldLordOrders, 0);
    assert.deepEqual(await read(), newLord);
    assert.deepEqual(errors, []);
    console.log('PASS alliance action replay and former suzerain controls', JSON.stringify({ allied, broken, free, newLord }));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
