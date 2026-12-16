'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function main() {
  const { browser, page, consoleCollector } = await launchGame('r36-dip-directional-war', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const turn = G.turn = 25;
      const originalRandom = Math.random;
      const pair = (first, second, status) => {
        G.diplo[`${first}-${second}`] = { status, rel: 60 };
        G.diplo[`${second}-${first}`] = { status, rel: 60 };
      };
      const stage = (aggressor, defender, status) => {
        G.diplo = {};
        pair(aggressor, defender, status);
        delete G.diplo[`${defender}-${aggressor}`];
        G.reputation[aggressor] = 100;
        delete G._warClaimStrength;
        delete G[`_diploCD_${aggressor}_${defender}`];
        delete G[`_diploCD_${defender}_${aggressor}`];
        return G.diplo[`${aggressor}-${defender}`];
      };
      const state = (aggressor, defender) => ({
        relation: { ...G.diplo[`${aggressor}-${defender}`] },
        missingReverse: !G.diplo[`${defender}-${aggressor}`],
        rep: G.reputation[aggressor],
        claim: G._warClaimStrength?.[`${aggressor}-${defender}`] ?? null,
        cooldown: G[`_diploCD_${aggressor}_${defender}`] ?? 0,
      });
      const ai = (fid, action) => {
        const { executed, skipped, errors } = executeClaudeActions(fid, [action]);
        return [executed, skipped, errors.filter(error => error.startsWith('ERR:'))];
      };

      stage('shu', 'wei', 'ally');
      diploWar('wei');
      const blockedPlayer = state('shu', 'wei');
      stage('shu', 'wei', 'neutral')._brokenAllyTurn = turn - 6;
      pair('shu', 'wu', 'ally');
      G.diplo['wu-wei'] = { status: 'neutral', rel: 60 };
      pair('wei', 'nanman', 'ally');
      G.diplo['nanman-shu'] = { status: 'neutral', rel: 60 };
      diploWar('wei');
      const player = { ...state('shu', 'wei'), linked: ['wu-wei', 'nanman-shu'].map(key => G.diplo[key]),
        missingLinkedReverses: ['wei-wu', 'shu-nanman'].every(key => !G.diplo[key]) };

      stage('wei', 'shu', 'neutral');
      const blockedAI = ai('wei', { type: 'break_alliance', target: 'shu' });
      stage('wei', 'shu', 'ally');
      const brokenAI = ai('wei', { type: 'break_alliance', target: 'shu' });
      const broken = state('wei', 'shu');
      const declaredAI = ai('wei', { type: 'declare_war', target: 'shu' });
      const declared = state('wei', 'shu');

      try {
        stage('wei', 'wu', 'enemy');
        const alreadyAtWar = _applyDriveWolfWar('wei', 'wu', 'shu');
        const stayedAtWar = state('wei', 'wu');
        stage('wei', 'wu', 'neutral')._brokenAllyTurn = turn - 6;
        G.diplo['shu-wei'] = { status: 'neutral', rel: 70 };
        G.factions.shu.res.gold = 1500;
        Math.random = () => 0;
        stratDriveWolf('wei', 'wu');
        const driven = { ...state('wei', 'wu'), gold: G.factions.shu.res.gold,
          strategyCd: G.strategyCD.shu.driveWolf, instigatorLinks: ['wei-shu', 'shu-wei'].map(key => G.diplo[key] ?? null) };
        stage('wei', 'wu', 'neutral');
        const noInstigator = _applyDriveWolfWar('wei', 'wu');
        const unprompted = state('wei', 'wu');
        return { turn, blockedPlayer, player, blockedAI, brokenAI, declaredAI, broken, declared,
          alreadyAtWar, stayedAtWar, driven, noInstigator, unprompted };
      } finally {
        Math.random = originalRandom;
      }
    });

    const clean = (status, rel) => ({ relation: { status, rel }, missingReverse: true, rep: 100, claim: null, cooldown: 0 });
    const war = (rel, fields, rep = 68) => ({ relation: { status: 'enemy', rel, _warDeclaredTurn: result.turn, ...fields },
      missingReverse: true, rep, claim: 'none', cooldown: 15 });
    assert.deepEqual(result.blockedPlayer, clean('ally', 60));
    const recentBreak = { _brokenAllyTurn: result.turn - 6, _betrayal: true };
    assert.deepEqual(result.player, { ...war(45, { ...recentBreak, _actedThisTurn: true }),
      linked: [45, 35].map(rel => ({ status: 'enemy', rel, _warDeclaredTurn: result.turn })),
      missingLinkedReverses: true });
    assert.deepEqual(result.blockedAI, [0, 1, []]);
    assert.deepEqual(result.brokenAI, [1, 0, []]);
    assert.deepEqual(result.broken, { ...clean('neutral', 40), relation: { status: 'neutral', rel: 40, _brokenAllyTurn: result.turn } });
    assert.deepEqual(result.declaredAI, [1, 0, []]);
    // Cao Cao halves Wei's betrayal penalty, while the unclaimed war penalty still applies in full.
    assert.deepEqual(result.declared, war(25, { _brokenAllyTurn: result.turn, _betrayal: true }, 78));
    assert.equal(result.alreadyAtWar, false);
    assert.deepEqual(result.stayedAtWar, clean('enemy', 60));
    assert.deepEqual(result.driven, { ...war(45, recentBreak, 78), gold: 0, strategyCd: 12,
      instigatorLinks: [null, { status: 'neutral', rel: 70 }] });
    assert.equal(result.noInstigator, true);
    assert.deepEqual(result.unprompted, war(45, {}, 88));
    consoleCollector.assertClean();
    console.log('PASS player/AI/scheme one-way war, defensive and offensive ally alignment, and no duplicate declaration');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
