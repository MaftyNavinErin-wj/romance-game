'use strict';
const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r34-core-tick-fallbacks');
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(async () => {
      const turnButton = document.getElementById('btnTurn');
      const turnParent = turnButton.parentNode;
      const nextSibling = turnButton.nextSibling;
      turnButton.remove();
      const fastButton = document.createElement('button');
      fastButton.id = 'btnFastForward';
      document.body.append(fastButton);
      fastButton.disabled = true;
      _fastForward = true;
      _resetTurnOverlay();
      const reset = !fastButton.disabled && !_fastForward;
      turnParent.insertBefore(turnButton, nextSibling);
      delete G.genNaturalDeathTurn;
      delete G.scoutReveals;
      delete G._cityChangeLog;
      const firstTurn = G.turn;
      await fastForwardTurns(1);
      return {
        reset, turns: G.turn - firstTurn, fastForward: _fastForward,
        fastButtonDisabled: fastButton.disabled
      };
    });
    assert.deepEqual(result, {reset: true, turns: 1, fastForward: false, fastButtonDisabled: false});
    console.log('PASS fast-forward and turn cleanup with optional state and absent turn control');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });


