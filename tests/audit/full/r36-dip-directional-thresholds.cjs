'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function main() {
  const { browser, page, consoleCollector } = await launchGame('r36-dip-directional-thresholds', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const turn = 12;
      const directions = ['shu-wei', 'wei-shu'];
      const cooldownKeys = ['_diploCD_shu_wei', '_diploCD_wei_shu'];
      const settle = (forward, reverse) => {
        G.turn = turn;
        G.diplo = Object.fromEntries(directions.flatMap((key, index) => {
          const relation = [forward, reverse][index];
          return relation ? [[key, { ...relation }]] : [];
        }));
        G.factions.shu.ethos = { mandate: 50, strategy: 50 };
        G.factions.wei.ethos = { mandate: 50, strategy: 50 };
        G.reputation.shu = 100;
        for (const key of cooldownKeys) delete G[key];
        delete G._warClaimStrength;
        checkDiplo();
        const thisTurnHostility = isHostile('shu', 'wei');
        G.turn++;
        const nextTurnHostility = isHostile('shu', 'wei');
        return {
          pair: directions.map(key => G.diplo[key] ?? null),
          rep: G.reputation.shu,
          cooldowns: cooldownKeys.map(key => G[key] ?? 0),
          claim: G._warClaimStrength?.['shu-wei'] ?? null,
          hostile: [thisTurnHostility, nextTurnHostility],
        };
      };
      const status = (status, rel, fields = {}) => ({ status, rel, ...fields });
      return {
        turn,
        reverseOnly: settle(null, status('neutral', 80)),
        belowAlliance: settle(status('neutral', 79.99), null),
        newAlliance: settle(status('neutral', 80), null),
        preservedAlliance: settle(status('ally', 30), null),
        brokenAlliance: settle(status('ally', 29.99), null),
        stillNeutral: settle(status('neutral', 10.01, { _brokenAllyTurn: turn - 6 }), null),
        freshBreak: settle(status('neutral', 10, { _brokenAllyTurn: turn - 6 }), null),
        staleBreak: settle(status('neutral', 10, { _brokenAllyTurn: turn - 7 }), null),
        evenVassal: settle(status('vassal', 50, { suzerain: 'wei' }), null),
        steadyVassal: settle(status('vassal', 20, { suzerain: 'wei' }), null),
        formerVassal: settle(status('vassal', 19, { suzerain: 'wei' }), null),
        unknownStatus: settle(status('old-status', 40), null),
      };
    });

    assert.deepEqual(result.reverseOnly.pair, [null, { status: 'neutral', rel: 80 }]);
    for (const [name, status] of Object.entries({ belowAlliance: 'neutral', newAlliance: 'ally',
      preservedAlliance: 'ally', brokenAlliance: 'neutral', stillNeutral: 'neutral',
      evenVassal: 'vassal', steadyVassal: 'vassal', formerVassal: 'neutral', unknownStatus: 'old-status' })) {
      assert.equal(result[name].pair[0].status, status, name);
      assert.equal(result[name].pair[1], null, name);
    }
    assert.equal(result.evenVassal.pair[0].rel, 50.05);
    assert.equal(result.steadyVassal.pair[0].suzerain, 'wei');
    assert.equal(result.formerVassal.pair[0].suzerain, undefined);
    assert.equal(result.unknownStatus.pair[0].rel, 40.05);
    assert.deepEqual(result.stillNeutral.cooldowns, [0, 0]);
    assert.deepEqual(result.stillNeutral.hostile, [false, false]);
    for (const war of [result.freshBreak, result.staleBreak]) {
      assert.equal(war.pair[0].status, 'enemy');
      assert.equal(war.pair[0]._warDeclaredTurn, result.turn);
      assert.equal(war.pair[1], null);
      assert.deepEqual(war.cooldowns, [15, 15]);
      assert.equal(war.claim, 'none');
      assert.deepEqual(war.hostile, [false, true]);
    }
    assert.equal(result.freshBreak.pair[0]._betrayal, true);
    assert.equal(result.staleBreak.pair[0]._betrayal, undefined);
    assert.equal(result.staleBreak.rep - result.freshBreak.rep, 20);
    consoleCollector.assertClean();
    console.log('PASS one-way relations, threshold ordering, six-turn betrayal, war activation, and vassal drift');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
