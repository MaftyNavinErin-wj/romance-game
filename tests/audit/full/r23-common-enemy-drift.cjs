'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r23-common-enemy-drift', context => context.route(/^https?:\/\//, route => route.abort()));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await start214ShuViaClicks(page);
    const result = await page.evaluate(() => {
      const pair = (a, b, status, rel, suzerain) => {
        for (const k of [a + '-' + b, b + '-' + a]) G.diplo[k] = { status, rel, suzerain };
      };
      const get = (a, b) => [a + '-' + b, b + '-' + a].map(k => G.diplo[k]);
      const read = (a, b) => get(a, b).map(d => [d.status, d.rel, d.suzerain ?? null]);
      for (const a of getScenarioFactions()) for (const b of getScenarioFactions()) {
        if (a < b) pair(a, b, 'neutral', 30);
      }
      pair('wei', 'wu', 'enemy', 30);
      G._commonEnemyDiploThisTurn = null;
      applyCommonEnemyDiploBonus('shu', 'shu', 5);
      applyCommonEnemyDiploBonus('rebel', 'wu', 5);
      const rejected = G._commonEnemyDiploThisTurn;
      applyCommonEnemyDiploBonus('shu', 'wu', 5);
      applyCommonEnemyDiploBonus('shu', 'wu', 5);
      applyCommonEnemyDiploBonus('shu', 'wu', 3);
      const common = [read('shu', 'wei'), read('shu', 'nanman')];
      const keys = Object.keys(G._commonEnemyDiploThisTurn);
      // Apply equal ethos so each expected delta includes the same +0.05 distance term.
      for (const fac of Object.values(G.factions)) fac.ethos = Object.fromEntries(ETHOS_DIMS.map(d => [d, 50]));
      pair('shu', 'wei', 'ally', 29);
      pair('shu', 'wu', 'ally', 85);
      pair('shu', 'nanman', 'vassal', 19, 'shu');
      pair('wei', 'wu', 'vassal', 51, 'wei');
      pair('wei', 'nanman', 'neutral', 30);
      pair('wu', 'nanman', 'neutral', 55);
      checkDiplo();
      return { rejected, common, keys, drift: [
        read('shu', 'wei'), read('shu', 'wu'), read('shu', 'nanman'),
        read('wei', 'wu'), read('wei', 'nanman'), read('wu', 'nanman'),
      ] };
    });
    assert.equal(result.rejected, null);
    assert.deepEqual(result.common, [
      [['neutral', 38, null], ['neutral', 38, null]],
      [['neutral', 30, null], ['neutral', 30, null]],
    ]);
    assert.deepEqual(result.keys, ['shu|wei|wu|5', 'shu|wei|wu|3']);
    const pair = (status, rel, lord = null) => [[status, rel, lord], [status, rel, lord]];
    const rounded = result.drift.map(ds => ds.map(([status, rel, lord]) => [status, Number(rel.toFixed(2)), lord]));
    assert.deepEqual(rounded, [
      pair('neutral', 29.15), pair('ally', 85.05), pair('neutral', 19.13),
      pair('vassal', 50.97, 'wei'), pair('neutral', 30.05), pair('neutral', 54.95),
    ]);
    assert.deepEqual(errors, []);
    console.log('PASS common enemy is awarded once per delta and drift dissolves only the low-relation vassal');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
