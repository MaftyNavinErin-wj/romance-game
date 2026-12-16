'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../visual_common');

async function main() {
  const { browser, page, consoleCollector } = await launchGame('r36-dip-ai-scheme-cooldown-repro', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(async () => {
      const city = Object.values(G.cities).find(current => current.fac === 'wu');
      const aiOrder = { type: 'scheme_rumor', target: 'wu', city: city.id };
      const runOrders = () => {
        const random = Math.random;
        const before = { shu: G.factions.shu.res.gold, wei: G.factions.wei.res.gold };
        try {
          Math.random = () => 0;
          stratRumor('wu', city.id);
          const ai = executeClaudeActions('wei', [aiOrder]);
          return {
            playerCost: before.shu - G.factions.shu.res.gold,
            aiCost: before.wei - G.factions.wei.res.gold,
            aiExecuted: ai.executed,
            aiSkipped: ai.skipped,
            aiErrors: ai.errors,
          };
        } finally {
          Math.random = random;
        }
      };
      const cooldowns = () => [G.strategyCD.shu.rumor, G.strategyCD.wei.rumor];
      G.factions.shu.res.gold = 10000;
      G.factions.wei.res.gold = 10000;
      const first = runOrders();
      const timeline = [cooldowns()];
      const startTurn = G.turn;
      _fastForward = true;
      try {
        for (let i = 0; i < 6; i++) {
          await nextTurn();
          timeline.push(cooldowns());
        }
      } finally {
        _fastForward = false;
      }
      G.factions.shu.res.gold = 10000;
      G.factions.wei.res.gold = 10000;
      const retry = runOrders();
      return { first, timeline, retry, turns: G.turn - startTurn, cityOwner: city.fac };
    });
    consoleCollector.assertClean();
    const settled = { playerCost: 600, aiCost: 600, aiExecuted: 1, aiSkipped: 0, aiErrors: [] };
    assert.deepEqual(result.first, settled);
    assert.equal(result.cityOwner, 'wu');
    assert.equal(result.turns, 6);
    assert.deepEqual(result.timeline.map(([player]) => player), [6, 5, 4, 3, 2, 1, 0]);
    assert.equal(result.retry.playerCost, 600);
    console.log(JSON.stringify(result));
    assert.deepEqual(result.timeline.map(([, ai]) => ai), [6, 5, 4, 3, 2, 1, 0],
      'Wei rumor cooldown should expire after six game turns so the next valid AI order can settle');
    assert.deepEqual(result.retry, settled);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
