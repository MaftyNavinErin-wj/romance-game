'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r8-ai-dismiss');
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = 'wei';
      const friendly = G.generals[fid].find(g => g.role !== 'ruler');
      const foreign = G.generals.shu.find(g => g.role !== 'ruler');
      const post = ALL_POSTS.find(p => p.tier === 1).name;
      for (const gen of [friendly, foreign]) {
        G.genPost[gen.name] = post;
        G.genLoyalty[gen.name] = 60;
        G.loyaltyAccum[gen.name] = 60;
      }
      const run = (...gens) => executeClaudeActions(fid, gens.map(({ name }) => ({
        type: 'dismiss_post', general: name,
      })));
      const orders = run(foreign, friendly, friendly);
      return {
        orders, post, foreignPost: G.genPost[foreign.name], friendlyPost: G.genPost[friendly.name],
        loyalty: [foreign, friendly].map(g => G.genLoyalty[g.name]),
        accumulated: [foreign, friendly].map(g => G.loyaltyAccum[g.name]),
        foreignDuty: hasChangedDutyThisTurn(foreign.name),
      };
    });
    assert.equal(result.orders.executed, 1);
    assert.equal(result.orders.skipped, 2);
    assert.equal(result.foreignPost, result.post);
    assert.equal(result.friendlyPost, undefined);
    assert.deepEqual(result.loyalty, [60, 57]);
    assert.deepEqual(result.accumulated, [60, 57]);
    assert.equal(!!result.foreignDuty, false);
    console.log('PASS AI may dismiss only an official of its own faction');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
