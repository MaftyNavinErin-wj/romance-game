'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function main() {
  const { browser, page, consoleCollector } = await launchGame('r34-dip-legacy-diplomacy', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const turn = G.turn;
      const pair = (status, rel) => {
        G.diplo['shu-wei'] = { status, rel };
        delete G.diplo['wei-shu'];
      };
      pair('neutral', 50);
      diploBreakAlliance('wei');
      const rejectedBreak = { ...G.diplo['shu-wei'] };
      pair('ally', 60);
      diploBreakAlliance('wei');
      const acceptedBreak = { ...G.diplo['shu-wei'] };
      const missingReverse = !G.diplo['wei-shu'];
      pair('enemy', 0);
      _applyPeaceAgreement('shu', 'shu');
      const rejectedPeace = G.diplo['shu-wei'].status;
      delete G.diplo['shu-wei'];
      G.diplo['wei-shu'] = { status: 'enemy', rel: 0 };
      _applyPeaceAgreement('shu', 'wei');
      const acceptedPeace = { ...G.diplo['wei-shu'] };
      const missingForward = !G.diplo['shu-wei'];
      const cd = [G._diploCD_shu_wei, G._diploCD_wei_shu];
      _diploMarkActed('wei');
      const acted = _diploActed('wei');
      return { turn, rejectedBreak, acceptedBreak, missingReverse, rejectedPeace,
        acceptedPeace, missingForward, cd, acted };
    });
    assert.deepEqual(result.rejectedBreak, { status: 'neutral', rel: 50 });
    assert.deepEqual(result.acceptedBreak, {
      status: 'neutral', rel: 40, _brokenAllyTurn: result.turn, _actedThisTurn: true,
    });
    assert.equal(result.missingReverse, true);
    assert.equal(result.rejectedPeace, 'enemy');
    assert.deepEqual(result.acceptedPeace, { status: 'neutral', rel: 40, _peaceTurn: result.turn });
    assert.equal(result.missingForward, true);
    assert.deepEqual(result.cd, [15, 15]);
    assert.equal(result.acted, false);
    consoleCollector.assertClean();
    console.log(JSON.stringify(result));
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
