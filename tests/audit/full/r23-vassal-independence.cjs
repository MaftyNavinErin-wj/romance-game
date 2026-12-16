'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r23-vassal-independence', context => context.route(/^https?:\/\//, route => route.abort()));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await start214ShuViaClicks(page);
    const result = await page.evaluate(() => {
      const setStatus = (status, rel, suzerain) => {
        for (const k of ['shu-wei', 'wei-shu']) G.diplo[k] = {status, rel, suzerain};
      };
      const read = () => ({
        cd: G._vassalIndepCD_shu ?? null,
        used: Boolean(G._diploActed_shu),
        pair: ['shu-wei', 'wei-shu'].map(k => {
          const d = G.diplo[k];
          return [d.status, d.rel, d.suzerain ?? null];
        }),
      });
      G.turn = 20;
      setStatus('neutral', 50);
      requestVassalIndependence('wei');
      const independent = read();
      setStatus('vassal', 50, 'wei');
      G._diploActed_shu = true;
      requestVassalIndependence('wei');
      const alreadyUsed = read();
      G._diploActed_shu = false;
      Math.random = () => 0.999;
      requestVassalIndependence('wei');
      const rejected = read();
      G.turn = 31;
      G._diploActed_shu = false;
      Math.random = () => 0;
      requestVassalIndependence('wei');
      const cooldown = read();
      G.turn = 32;
      requestVassalIndependence('wei');
      const accepted = read();
      requestVassalIndependence('wei');
      return { independent, alreadyUsed, rejected, cooldown, accepted, replay: read() };
    });
    const same = (cd, used, status, rel, lord = null) => ({
      cd, used, pair: [[status, rel, lord], [status, rel, lord]],
    });
    assert.deepEqual(result.independent, same(null, false, 'neutral', 50));
    assert.deepEqual(result.alreadyUsed, same(null, true, 'vassal', 50, 'wei'));
    assert.deepEqual(result.rejected, same(32, true, 'vassal', 42, 'wei'));
    assert.deepEqual(result.cooldown, same(32, false, 'vassal', 42, 'wei'));
    assert.deepEqual(result.accepted, same(44, true, 'neutral', 37));
    assert.deepEqual(result.replay, result.accepted);
    assert.deepEqual(errors, []);
    console.log('PASS independence rejection, cooldown boundary and stale replay');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
