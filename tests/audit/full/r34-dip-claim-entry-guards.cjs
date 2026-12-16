'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function main() {
  const { browser, page, consoleCollector } = await launchGame('r34-dip-claim-entry-guards', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const zero = Object.keys(CLAIM_TYPES).find(id => CLAIM_TYPES[id].prepTime === 0);
      startClaimPrepUI('wei', zero);
      const readyClaim = { ...G.claims['shu-wei'] };
      startClaimPrep('shu', 'wu', 'missing');
      const preservedClaim = { ...G.claims['shu-wei'] };
      const missingClaim = !G.claims['shu-wu'];
      const identityBefore = getFactionIdentity('shu').type;
      playerEnthrone();
      const identityAfter = getFactionIdentity('shu').type;
      delete G.reputation;
      applyReputationPenalty('shu', 'unknown');
      const repAfterUnknown = { ...G.reputation };
      applyReputationPenalty('shu', 'relapse');
      const repAfterRelapse = { ...G.reputation };
      return { zero, turn: G.turn, readyClaim, preservedClaim, missingClaim,
        identityBefore, identityAfter, repAfterUnknown, repAfterRelapse };
    });
    assert.ok(result.zero);
    assert.deepEqual(result.readyClaim, {
      type: result.zero, prepTurns: 0, ready: true, readyTurn: result.turn,
    });
    assert.deepEqual(result.preservedClaim, result.readyClaim);
    assert.equal(result.missingClaim, true);
    assert.equal(result.identityAfter, result.identityBefore);
    assert.deepEqual(result.repAfterUnknown, { wei: 45, shu: 80, wu: 60, nanman: 30 });
    assert.deepEqual(result.repAfterRelapse, { wei: 45, shu: 65, wu: 60, nanman: 30 });
    consoleCollector.assertClean();
    console.log(JSON.stringify(result));
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
