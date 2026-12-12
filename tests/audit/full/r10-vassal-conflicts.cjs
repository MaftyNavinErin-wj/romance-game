'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r10-vassal-conflicts');
  const click = action => page.locator(`button[onclick="${action}"]`).click();
  const snapshot = () => page.evaluate(() => {
    const { player, lord, ally, junior, oldEnemy, newEnemy, challenger } = window.fixture;
    const pair = (a, b) => [G.diplo[a + '-' + b], G.diplo[b + '-' + a]]
      .map(d => [d.status, d.rel, d.suzerain ?? null, d._warDeclaredTurn ?? null, d._peaceTurn ?? null]);
    return {
      turn: G.turn,
      submission: pair(player, lord),
      ally: pair(player, ally),
      junior: pair(player, junior),
      oldWar: pair(player, oldEnemy),
      inherited: pair(player, newEnemy),
      challenger: pair(player, challenger),
      defensiveFollow: pair(junior, lord),
      crossAlly: pair(ally, lord),
      suzerain: getSuzerain(player),
      juniorSuzerain: getSuzerain(junior),
      cooldown: G['_vassalIndepCD_' + player] ?? null,
      peaceCD: [G[`_diploCD_${player}_${oldEnemy}`], G[`_diploCD_${oldEnemy}_${player}`]],
      claim: G._warClaimStrength[player + '-' + oldEnemy] ?? null,
      acted: Boolean(G['_diploActed_' + player]),
    };
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    page.setDefaultTimeout(6000);
    await page.locator('#titleScreen .primary').click();
    await page.locator('[onclick="onScenarioSelect(\'190\')"]').click();
    await page.locator('[onclick="startAs(\'caocao\',\'190\')"]').click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
    const ids = await page.evaluate(() => {
      const player = G.playerFac;
      // Rank existing factions for the submission button's power gate.
      const others = getScenarioFactions().filter(id => id !== player).sort((a, b) => powerIndex(b) - powerIndex(a));
      const [lord, ally, junior, oldEnemy, newEnemy, challenger] = others;
      function pair(a, b, status = 'neutral', suzerain) {
        for (const key of [a + '-' + b, b + '-' + a]) G.diplo[key] = { status, rel: 50, suzerain };
      }
      for (const other of others) {
        pair(player, other);
        if (other !== lord) pair(lord, other);
        if (other !== challenger) pair(challenger, other);
      }
      pair(player, ally, 'ally');
      pair(player, junior, 'vassal', player);
      pair(player, oldEnemy, 'enemy');
      pair(lord, newEnemy, 'enemy');
      G._warClaimStrength = { [player + '-' + oldEnemy]: 2 };
      window.fixture = { player, lord, ally, junior, oldEnemy, newEnemy, challenger, pair };
      Math.random = () => 0;
      return { player, lord, junior };
    });
    const { player, lord, junior } = ids;
    const sides = (status, relation, suzerain = null, war = null, peace = null) =>
      Array.from({ length: 2 }, () => [status, relation, suzerain, war, peace]);
    await page.locator('.tab[onclick="switchTab(\'dip\')"]').click();
    const before = await snapshot();
    assert.equal(before.juniorSuzerain, player);
    await click(`diploSubmitVassal('${player}', '${lord}')`);
    const submitted = await snapshot();
    assert.deepEqual(submitted.submission, sides('vassal', 60, lord));
    assert.equal(submitted.suzerain, lord);
    assert.deepEqual(submitted.ally, sides('neutral', 50));
    assert.deepEqual(submitted.junior, sides('neutral', 50));
    assert.equal(submitted.juniorSuzerain, null);
    assert.deepEqual(submitted.oldWar, sides('neutral', 45, null, null, submitted.turn));
    assert.deepEqual(submitted.inherited, sides('enemy', 40, null, submitted.turn));
    assert.deepEqual(submitted.peaceCD, [15, 15]);
    assert.equal(submitted.claim, null);

    const independence = `requestVassalIndependence('${lord}')`;
    const independenceButton = page.locator('#rightContent .dip-item').filter({ has: page.locator(`[onclick*="showDiploBreakdown(event,'${lord}')"]`) }).locator('button[disabled].dip-btn-warn');
    assert.equal(await independenceButton.isDisabled(), true);
    await page.evaluate(lord => requestVassalIndependence(lord), lord);
    assert.deepEqual(await snapshot(), submitted);
    await page.evaluate(() => {
      delete G['_diploActed_' + G.playerFac];
      Math.random = () => 0.99;
      renderRight();
    });
    await click(independence);
    const denied = await snapshot();
    assert.deepEqual(denied.submission, sides('vassal', 52, lord));
    assert.equal(denied.cooldown, denied.turn + 12);
    assert.equal(denied.acted, true);

    await page.evaluate(() => {
      delete G['_diploActed_' + G.playerFac];
      G.turn = G['_vassalIndepCD_' + G.playerFac] - 1;
      Math.random = () => 0;
      renderRight();
    });
    assert.equal(await independenceButton.isDisabled(), true);
    const cooling = await snapshot();
    await page.evaluate(lord => requestVassalIndependence(lord), lord);
    assert.deepEqual(await snapshot(), cooling);

    const follow = await page.evaluate(() => {
      const { player, lord, challenger, ally, junior, pair } = window.fixture;
      // The aggressor's ally is also allied to the defender. The defender's
      // other ally has a neutral relation to the aggressor.
      pair(lord, ally, 'ally');
      pair(challenger, ally, 'ally');
      pair(challenger, junior, 'ally');
      return executeClaudeActions(lord, [{ type: 'declare_war', target: challenger }]).executed;
    });
    assert.equal(follow, 1);
    const war = await snapshot();
    assert.deepEqual(war.challenger, sides('enemy', 35, null, war.turn));
    assert.deepEqual(war.defensiveFollow, sides('enemy', 25, null, war.turn));
    assert.deepEqual(war.crossAlly, sides('ally', 32));
    assert.deepEqual(war.submission, sides('vassal', 42, lord));

    await page.evaluate(() => { G.turn++; renderRight(); });
    await click(independence);
    const independent = await snapshot();
    assert.deepEqual(independent.submission, sides('neutral', 37));
    assert.equal(independent.suzerain, null);
    assert.equal(independent.cooldown, independent.turn + 12);
    assert.deepEqual(independent.challenger, war.challenger);

    await page.evaluate(() => {
      const { player, junior, pair } = window.fixture;
      pair(player, junior, 'vassal', player);
      renderRight();
    });
    assert.equal(await page.evaluate(({ player, junior }) => playerReleaseVassal(junior, player), ids), false);
    await click(`playerReleaseVassal('${player}', '${junior}')`);
    const released = await snapshot();
    assert.deepEqual(released.junior, sides('neutral', 55));
    assert.equal(released.juniorSuzerain, null);
    assert.equal(await page.evaluate(({ player, junior }) => playerReleaseVassal(player, junior), ids), false);
    assert.deepEqual(await snapshot(), released);
    assert.deepEqual(errors, []);
    console.log('PASS vassal conflicts, war follow, independence, release', JSON.stringify({ ids, submitted, denied, war, independent, released }));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
