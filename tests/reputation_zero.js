'use strict';
const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

(async () => {
  const { page, browser } = await launchGame('reputation_zero');
  try {
    const results = await page.evaluate(async () => {
      startAs('caocao', '190');
      const history = [G.reputation.caocao];
      for (const target of getScenarioFactions()) {
        if (G.diplo['caocao-' + target]?.status !== 'neutral') continue;
        diploWar(target, null);
        history.push(G.reputation.caocao);
        if (history.length === 6) break;
      }
      applyReputationPenalty('caocao', 'betray');
      const afterPenalty = G.reputation.caocao;
      G.reputation.caocao = 0;
      await nextTurn();
      return { history, afterPenalty, recovered: G.reputation.caocao };
    });
    console.log(results);
    assert.deepEqual(results.history, [45, 33, 21, 9, 0, 0]);
    assert.equal(results.afterPenalty, 0);
    assert.equal(results.recovered, 0.2);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
