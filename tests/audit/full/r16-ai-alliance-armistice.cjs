'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r16-ai-alliance-armistice');
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = 'nanman', target = 'wei';
      const pair = ['nanman-wei', 'wei-nanman'];
      const faction = G.factions[fid];
      const run = type => {
        const { executed, skipped } = executeClaudeActions(fid, [{ type, target }]);
        return [executed, skipped];
      };
      const stage = (status, rel, gold) => {
        faction.res.gold = gold;
        for (const key of pair) G.diplo[key] = { status, rel };
      };
      const snapshot = () => ({
        gold: faction.res.gold,
        relations: pair.map(key => [G.diplo[key].status, G.diplo[key].rel,
          G.diplo[key]._peaceTurn ?? null, G.diplo[key]._brokenAllyTurn ?? null]),
        cds: [G._diploCD_nanman_wei ?? null, G._diploCD_wei_nanman ?? null],
        strengths: pair.map(key => G._warClaimStrength?.[key] ?? null),
        hooks: pair.map(key => G._claimGentryHook?.[key] ?? null),
        journal: (_claudeAI._strategyMemory[fid]?.war_journal ?? []).length,
      });
      const attempt = order => {
        const before = snapshot();
        const counts = run(order);
        const after = snapshot();
        return { counts, before, after };
      };
      delete G._diploCD_nanman_wei;
      delete G._diploCD_wei_nanman;
      G.reputation[fid] = 0;
      Math.random = () => 0;
      stage('neutral', 74.99, 500);
      const lowRelation = attempt('propose_alliance');
      stage('neutral', 75, 499);
      const poorAlliance = attempt('propose_alliance');
      stage('neutral', 75, 500);
      Math.random = () => 0.9999;
      const refused = attempt('propose_alliance');

      faction.res.gold = 500;
      Math.random = () => 0;
      const held = attempt('propose_alliance');
      for (let count = 0; count < 4; count++) _decayDiploCDForFac(fid);
      const finalCooldown = attempt('propose_alliance');
      _decayDiploCDForFac(fid);
      const accepted = attempt('propose_alliance');
      const wrongPeaceStatus = attempt('diplo_armistice');
      const broken = attempt('break_alliance');
      const staleBreak = attempt('break_alliance');

      G.factions[target].res.gold = 100000000;
      G._warClaimStrength = { [pair[0]]: 'weak', [pair[1]]: 'medium' };
      G._claimGentryHook = { [pair[0]]: -10, [pair[1]]: 0 };
      stage('enemy', 10, 999);
      const poorPeace = attempt('diplo_armistice');
      const rawPeaceWillingness = peaceWillingness(target, fid);
      stage('enemy', 10, 1000);
      Math.random = () => 0.05;
      const rejectedPeace = attempt('diplo_armistice');
      faction.res.gold = 1000;
      Math.random = () => 0.049;
      const agreedPeace = attempt('diplo_armistice');
      const immediateWar = attempt('declare_war');
      return {
        turn: G.turn, rawPeaceWillingness, lowRelation, poorAlliance, refused, held, finalCooldown,
        accepted, wrongPeaceStatus, broken, staleBreak, poorPeace, rejectedPeace, agreedPeace, immediateWar,
      };
    });
    const bilateral = (status, rel, peace = null, broken = null) =>
      Array.from({ length: 2 }, () => [status, rel, peace, broken]);
    const { refused, held, finalCooldown, accepted, broken, rejectedPeace, agreedPeace } = result;
    for (const blocked of [result.lowRelation, result.poorAlliance, held, finalCooldown,
      result.wrongPeaceStatus, result.staleBreak, result.poorPeace, result.immediateWar]) {
      assert.deepEqual(blocked.counts, [0, 1]);
      assert.deepEqual(blocked.after, blocked.before);
    }
    assert.deepEqual(refused.counts, [1, 0]);
    assert.deepEqual(refused.after, { ...refused.before, gold: 250, relations: bilateral('neutral', 77), cds: [5, null] });
    assert.deepEqual(held.after.cds, [5, null]);
    assert.deepEqual(finalCooldown.after.cds, [1, null]);
    assert.deepEqual(accepted.counts, [1, 0]);
    assert.deepEqual(accepted.after, { ...accepted.before, gold: 0, relations: bilateral('ally', 77), cds: [0, null] });
    assert.deepEqual(broken.counts, [1, 0]);
    assert.deepEqual(broken.after, { ...broken.before, relations: bilateral('neutral', 57, null, result.turn) });

    assert.ok(result.rawPeaceWillingness < 0.23, 'reputation penalty forces the minimum five percent chance');
    assert.deepEqual(rejectedPeace.counts, [1, 0]);
    assert.deepEqual(rejectedPeace.after, { ...rejectedPeace.before, gold: 700, relations: bilateral('enemy', 13) });
    assert.deepEqual(agreedPeace.counts, [1, 0]);
    assert.deepEqual(agreedPeace.after, {
      ...agreedPeace.before, gold: 0, relations: bilateral('neutral', 40, result.turn),
      cds: [15, 15], strengths: [null, null], hooks: [null, null], journal: agreedPeace.before.journal + 1,
    });
    console.log('PASS AI diplomacy proposal, refusal, alliance cooldown, and minimum peace chance', JSON.stringify(result));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
