'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function checkEscalation(page, { entry, recentBetrayal, recentPeace }) {
  await page.reload();
  await start214ShuDirect(page);
  return page.evaluate(({ entry, recentBetrayal, recentPeace }) => {
    const aggressor = 'shu', target = 'wei', ally = 'wu';
    const setPair = (first, second, status, rel) => {
      G.diplo[first + '-' + second] = { status, rel };
      G.diplo[second + '-' + first] = { status, rel };
    };
    G.turn = 100;
    for (const first of getScenarioFactions()) {
      for (const second of getScenarioFactions()) {
        if (first >= second) continue;
        setPair(first, second, 'neutral', 50);
        G['_diploCD_' + first + '_' + second] = 0;
        G['_diploCD_' + second + '_' + first] = 0;
      }
    }
    setPair(aggressor, ally, 'ally', 65);
    setPair(aggressor, target, 'neutral', entry === 'threshold' ? 10 : 25);
    const forward = G.diplo['shu-wei'];
    forward._brokenAllyTurn = G.turn - (recentBetrayal ? 6 : 7);
    forward._peaceTurn = G.turn - (recentPeace ? 3 : 4);
    G.reputation[aggressor] = 80;
    const faction = G.factions[aggressor];
    faction.ethos.mandate = 50;
    faction._ethosLog = [];
    if (entry === 'threshold') {
      checkDiplo();
    } else {
      const claim = getAvailableClaims(aggressor, target).find(option => option.id === 'restore_han');
      if (!claim) throw new Error('Expected available restore_han claim');
      startClaimPrep(aggressor, target, claim.id);
      for (let i = 0; i < claim.prepTime; i++) processClaimPrep();
      if (!getReadyClaim(aggressor, target)) throw new Error('Expected a ready claim');
      Math.random = () => 0;
      aiDoDiplo(aggressor);
    }
    const pairs = ['shu-wei', 'wei-shu', 'wu-wei', 'wei-wu', 'shu-wu'];
    return {
      states: pairs.map(key => G.diplo[key].status),
      warTurns: pairs.map(key => G.diplo[key]._warDeclaredTurn ?? null),
      betrayal: pairs.map(key => G.diplo[key]._betrayal === true),
      reputation: G.reputation[aggressor],
      cooldowns: [G._diploCD_shu_wei, G._diploCD_wei_shu],
      strength: G._warClaimStrength['shu-wei'],
      mandateChanges: faction._ethosLog.filter(change => change.dim === 'mandate').map(change => change.delta),
      allyTargetRel: G.diplo['wu-wei'].rel,
    };
  }, { entry, recentBetrayal, recentPeace });
}

async function main() {
  const { browser, page, consoleCollector } = await launchGame('r33-dip-war-escalation', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    for (const entry of ['threshold', 'automatic']) {
      for (const [recentBetrayal, recentPeace] of [[true, true], [true, false], [false, true], [false, false]]) {
        const actual = await checkEscalation(page, { entry, recentBetrayal, recentPeace });
        console.log(JSON.stringify({ entry, recentBetrayal, recentPeace, actual }));
        assert.deepEqual(actual.states, ['enemy', 'enemy', 'enemy', 'enemy', 'ally']);
        assert.deepEqual(actual.warTurns, [100, 100, 100, 100, null]);
        assert.deepEqual(actual.betrayal, [recentBetrayal, recentBetrayal, false, false, false]);
        assert.equal(actual.reputation, 80 - (recentBetrayal ? 20 : 0) - (recentPeace ? 15 : 0) - (entry === 'threshold' ? 12 : 0));
        assert.deepEqual(actual.cooldowns, entry === 'threshold' ? [15, 15] : [15, 0]);
        assert.equal(actual.strength, entry === 'threshold' ? 'none' : 'strong');
        assert.deepEqual(actual.mandateChanges, entry === 'threshold' ? [4] : [-5]);
        const allyTargetRel = entry === 'threshold' ? 34.85 : 35;
        assert.ok(Math.abs(actual.allyTargetRel - allyTargetRel) < 1e-9);
      }
    }
    consoleCollector.assertClean();
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
