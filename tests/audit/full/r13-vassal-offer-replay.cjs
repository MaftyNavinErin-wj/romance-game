'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r13-vassal-offer-replay');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    page.setDefaultTimeout(6000);
    await start214ShuViaClicks(page);
    const open = () => page.evaluate(() => showDiploVassal({ vassal: 'wu', suzerain: 'shu', type: 'aiSubmit' }));
    const answer = choice => page.locator(`[data-vassal-answers] button[value="${choice}"]`);
    const read = () => page.evaluate(() => ({
      sides: ['wu-shu', 'shu-wu'].map(key => {
        const d = G.diplo[key];
        return [d.status, d.rel, d.suzerain ?? null];
      }),
      holder: getSuzerain('wu'),
      cds: [G._diploCD_wu_shu ?? null, G._diploCD_shu_wu ?? null],
      active: _activeVassalOffer,
    }));
    await page.evaluate(() => {
      for (const key of ['wu-shu', 'shu-wu']) G.diplo[key] = { status: 'neutral', rel: 60 };
      delete G._diploCD_shu_wu;
      delete G._diploCD_wu_shu;
    });
    await open();
    const old = await answer('accept').elementHandle();
    await open();
    const awaiting = await read();
    assert.deepEqual(awaiting, {
      sides: [['neutral', 60, null], ['neutral', 60, null]],
      holder: null, cds: [null, null], active: { vassal: 'wu', suzerain: 'shu', type: 'aiSubmit' },
    });
    // The detached button still bubbles through its original answers container.
    // Its offer has the same faction IDs as the new one but a different identity.
    await old.evaluate(button => button.click());
    assert.deepEqual(await read(), awaiting);
    const reject = await answer('reject').elementHandle();
    await answer('reject').click();
    const refused = await read();
    assert.deepEqual(refused, { ...awaiting, active: null, sides: [['neutral', 50, null], ['neutral', 50, null]] });
    await reject.evaluate(button => button.click());
    assert.deepEqual(await read(), refused);
    await page.locator('#genericModal').waitFor({ state: 'hidden' });

    await open();
    const accept = await answer('accept').elementHandle();
    await answer('accept').click();
    const accepted = await read();
    assert.deepEqual(accepted, {
      sides: [['vassal', 60, 'shu'], ['vassal', 60, 'shu']],
      holder: 'shu', cds: [10, 10], active: null,
    });
    await accept.evaluate(button => button.click());
    await old.evaluate(button => button.click());
    await reject.evaluate(button => button.click());
    assert.deepEqual(await read(), accepted);
    await page.locator('#genericModal').waitFor({ state: 'hidden' });
    assert.deepEqual(errors, []);
    console.log('PASS vassal offer replacement and repeated answers', JSON.stringify({ awaiting, refused, accepted }));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
