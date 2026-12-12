'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r18-wild-order', async context => {
    await context.route(/^https?:\/\//, route => route.abort());
    await context.route('https://fonts.googleapis.com/**', route => route.fulfill({ contentType: 'text/css', body: '' }));
  });
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(async () => {
      const fid = 'wei';
      const name = '\u5b5f\u8fbe';
      const missing = 'missing wild general';
      const faction = G.factions[fid];
      const firstTurn = G.turn;
      const order = general => ({ type: 'recruit_wild', general });
      G.wildPool = [name, missing];
      _claudeAI.enabled = true;
      for (const other of getScenarioFactions()) {
        if (other !== fid && other !== G.playerFac) G.factions[other]._eliminated = true;
      }
      const originalExecute = executeClaudeActions;
      const originalApi = callClaudeAPI;
      const originalBudget = _aiCalcBudget;
      const originalRandom = Math.random;
      const fallbackMarker = new Error('rule AI fallback reached');
      let orders;
      let fallback;
      let calls;
      let stats;
      callClaudeAPI = async factionId => {
        calls.push(factionId);
        return { actions: orders };
      };
      executeClaudeActions = (factionId, actions) => {
        const result = originalExecute(factionId, actions);
        stats = [result.executed, result.skipped];
        return result;
      };
      _aiCalcBudget = factionId => {
        fallback.push(factionId);
        throw fallbackMarker;
      };
      async function step(actions, gold, roll) {
        orders = actions;
        calls = [];
        fallback = [];
        faction.res.gold = gold;
        Math.random = () => roll;
        try {
          await runAI();
        } catch (error) {
          if (error !== fallbackMarker) throw error;
        }
        return {
          calls, stats, fallback, gold: faction.res.gold,
          cooldown: G.wildRecruitCD[name] ?? null,
          missingCooldown: G.wildRecruitCD[missing] ?? null,
          inPool: G.wildPool.includes(name),
          members: G.generals[fid].filter(g => g.name === name).length,
        };
      }

      try {
        const definitionMissing = await step([order(missing)], 3500, 0);
        const insufficient = await step([order(name)], 1499, 0);
        const refusal = await step([order(name)], 3500, 0.999999);
        const repeatedRefusal = await step([order(name)], 2000, 0);
        G.turn += 2;
        const cooling = await step([order(name)], 2000, 0);
        G.turn++;
        const retryPoor = await step([order(name)], 1999, 0);
        const accepted = await step([order(name), order(name)], 2000, 0);
        const duplicateOnly = await step([order(name)], 9999, 0);
        return { name, firstTurn, definitionMissing, insufficient, refusal, repeatedRefusal, cooling, retryPoor, accepted, duplicateOnly };
      } finally {
        executeClaudeActions = originalExecute;
        callClaudeAPI = originalApi;
        _aiCalcBudget = originalBudget;
        Math.random = originalRandom;
      }
    });
    const untouched = {
      calls: ['wei'], stats: [0, 1], fallback: ['wei'], cooldown: null, missingCooldown: null, inPool: true, members: 0,
    };
    const cooling = { ...untouched, cooldown: { until: result.firstTurn + 3, failCount: 1 } };
    assert.deepEqual(result.definitionMissing, { ...untouched, gold: 3500 });
    assert.deepEqual(result.insufficient, { ...untouched, gold: 1499 });
    assert.deepEqual(result.refusal, { ...cooling, stats: [1, 0], fallback: [], gold: 2000 });
    assert.deepEqual(result.repeatedRefusal, { ...cooling, gold: 2000 });
    assert.deepEqual(result.cooling, { ...cooling, gold: 2000 });
    assert.deepEqual(result.retryPoor, { ...cooling, gold: 1999 });
    const recruited = { ...untouched, inPool: false, members: 1 };
    assert.deepEqual(result.accepted, { ...recruited, stats: [1, 1], fallback: [], gold: 0 });
    assert.deepEqual(result.duplicateOnly, { ...recruited, gold: 9999 });
    console.log(JSON.stringify(result));
    consoleCollector.assertClean();
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
