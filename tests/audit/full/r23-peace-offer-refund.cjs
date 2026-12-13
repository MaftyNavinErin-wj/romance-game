'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r23-peace-offer-refund', context => context.route(/^https?:\/\//, route => route.abort()));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await start214ShuViaClicks(page);
    const baseline = await page.evaluate(() => {
      for (const k of ['shu-wei', 'wei-shu', 'shu-wu', 'wu-shu']) G.diplo[k] = {status: 'enemy', rel: 20};
      G.factions.wei.res.gold = 250;  // 1000 already reserved when the offer was queued
      G.factions.wu.res.gold = 900;
      showDiploSueForPeace({from: 'wei', to: 'shu'});
      window.readPeaceLedger = () => ({
        gold: [G.factions.wei.res.gold, G.factions.wu.res.gold],
        active: _activePeaceOffer?.from ?? null,
        pairs: ['shu-wei', 'wei-shu', 'shu-wu', 'wu-shu'].map(k => [G.diplo[k].status, G.diplo[k].rel]),
        cds: [G._diploCD_shu_wei ?? null, G._diploCD_wei_shu ?? null],
      });
      return readPeaceLedger();
    });
    const reject = page.locator('button[onclick="rejectPeaceOffer(\'wei\')"]');
    const old = await reject.elementHandle();
    const mismatch = await page.evaluate(() => {
      acceptPeaceOffer('wu');
      rejectPeaceOffer('wu');
      return readPeaceLedger();
    });
    assert.deepEqual(mismatch, baseline);
    await reject.click();
    const paid = await page.evaluate(() => readPeaceLedger());
    assert.deepEqual(paid, { gold: [950, 900], active: null,
      pairs: [['enemy', 15], ['enemy', 15], ['enemy', 20], ['enemy', 20]], cds: baseline.cds });
    await page.evaluate(() => showDiploSueForPeace({from: 'wu', to: 'shu'}));
    await old.evaluate(button => button.click());
    assert.deepEqual(await page.evaluate(() => readPeaceLedger()), { ...paid, active: 'wu' });
    await page.locator('button[onclick="acceptPeaceOffer(\'wu\')"]').click();
    const after = await page.evaluate(() => readPeaceLedger());
    assert.deepEqual(after.gold, [950, 900]);
    assert.equal(after.active, null);
    assert.deepEqual(after.pairs.slice(0, 2), paid.pairs.slice(0, 2));
    assert.deepEqual(after.pairs.slice(2).map(pair => pair[0]), ['neutral', 'neutral']);

    // A save may contain a pact recorded on only one side and no claim ledgers.
    const legacy = await page.evaluate(() => {
      delete G.diplo['wei-shu'];
      G._warClaimStrength = null;
      G._claimGentryHook = null;
      G.diplo['shu-wei'] = {status: 'enemy', rel: 14};
      showDiploSueForPeace({from: 'wei', to: 'shu'});
      acceptPeaceOffer('wei');
      return {
        oneWay: G.diplo['shu-wei'],
        reverse: G.diplo['wei-shu'] ?? null,
        cd: [G._diploCD_shu_wei, G._diploCD_wei_shu],
        turn: G.turn,
      };
    });
    assert.equal(legacy.oneWay.status, 'neutral');
    assert.equal(legacy.oneWay._peaceTurn, legacy.turn);
    assert.equal(legacy.reverse, null);
    assert.deepEqual(legacy.cd, [15, 15]);

    assert.deepEqual(errors, []);
    console.log('PASS peace offer rejection refunds exactly once and a different offer survives stale replay');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
