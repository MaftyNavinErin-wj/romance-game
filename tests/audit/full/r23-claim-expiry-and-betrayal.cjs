'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r23-claim-expiry-and-betrayal', context => context.route(/^https?:\/\//, route => route.abort()));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await start214ShuViaClicks(page);
    const result = await page.evaluate(() => {
      G.turn = 30;
      G.feuds = {'shu-wu': {turn: G.turn}};
      G.claims = {};
      for (const k of ['shu-wu', 'wu-shu']) G.diplo[k] = {status: 'neutral', rel: 55};
      G._diploCD_shu_wu = 0;
      const war = claim => executeClaudeActions('shu', [{type: 'declare_war', target: 'wu', claim}]).executed;
      startClaimPrepUI('wu', 'blood_feud');
      const immediate = war('blood_feud');
      G.turn++;
      processClaimPrep();
      const halfway = structuredClone(G.claims['shu-wu']);
      G.turn++;
      processClaimPrep();
      const ready = getReadyClaim('shu', 'wu')?.type;
      G.turn += 12;
      processClaimPrep();
      const atLimit = getReadyClaim('shu', 'wu')?.type;
      G.turn++;
      processClaimPrep();
      const expired = war('blood_feud');
      G.turn = 60;
      G.reputation.shu = 95;
      G.diplo['shu-wu']._brokenAllyTurn = 54;
      G.diplo['shu-wu']._peaceTurn = 57;
      const accepted = war(null);
      return {immediate, halfway, ready, atLimit, expired, accepted, rep: G.reputation.shu,
        sides: ['shu-wu', 'wu-shu'].map(k => {
          const d = G.diplo[k];
          return [d.status, d.rel, d._warDeclaredTurn, d._betrayal];
        }),
        claim: G.claims['shu-wu'] ?? null, strength: G._warClaimStrength['shu-wu'],
      };
    });
    assert.equal(result.immediate, 0);
    assert.deepEqual(result.halfway, {type: 'blood_feud', prepTurns: 1, ready: false, readyTurn: null});
    assert.deepEqual([result.ready, result.atLimit, result.expired, result.accepted], ['blood_feud', 'blood_feud', 0, 1]);
    assert.equal(result.rep, 48);
    assert.deepEqual(result.sides, [['enemy', 40, 60, true], ['enemy', 40, 60, true]]);
    assert.equal(result.claim, null);
    assert.equal(result.strength, 'none');
    assert.deepEqual(errors, []);
    console.log('PASS claim preparation and expiry boundaries, betrayal and relapse stack once');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
