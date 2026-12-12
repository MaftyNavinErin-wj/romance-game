'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r15-natural-diplomacy');
  try {
    await start214ShuDirect(page);
    const outcomes = await page.evaluate(() => {
      const sides = (a, b) => [a + '-' + b, b + '-' + a];
      const stagePair = (a, b, status, rel, fields = {}) => {
        for (const key of sides(a, b)) G.diplo[key] = { status, rel, ...fields };
      };
      const read = (a, b) => sides(a, b).map(key => {
        const d = G.diplo[key];
        return {
          status: d.status, rel: Math.round(d.rel * 100) / 100, suzerain: d.suzerain ?? null,
          warTurn: d._warDeclaredTurn ?? null, betrayal: Boolean(d._betrayal),
        };
      });
      const events = [];
      const fireEvent = triggerFactionEvent;
      triggerFactionEvent = (kind, fid, context) => {
        events.push([kind, fid]);
        return fireEvent(kind, fid, context);
      };
      const fids = getScenarioFactions();
      const reset = () => {
        G.turn = 20;
        events.length = 0;
        G.reputation.shu = 90;
        G._warClaimStrength = {};
        G._claimGentryHook = {};
        G.claims = {};
        for (const a of fids) {
          G.factions[a].ethos = { mandate: 0, power: 0, civil: 0, military: 0, strategy: 0 };
          for (const b of fids) {
            if (a < b) stagePair(a, b, 'neutral', 50);
            delete G[`_diploCD_${a}_${b}`];
          }
        }
      };
      function settle(status, rel, fields) {
        reset();
        stagePair('shu', 'wei', status, rel, fields);
        checkDiplo();
        return { sides: read('shu', 'wei'), events: [...events],
          holder: getSuzerain('shu'), rep: G.reputation.shu,
          warCD: [G._diploCD_shu_wei ?? null, G._diploCD_wei_shu ?? null],
          strength: G._warClaimStrength['shu-wei'] ?? null, hook: G._claimGentryHook['shu-wei'] ?? null };
      }
      const emerging = [79.99, 80].map(rel => settle('neutral', rel));
      const breaking = [30, 29.99].map(rel => settle('ally', rel));
      const breakingVassal = [19.90, 19.86].map(rel => settle('vassal', rel, { suzerain: 'wei' }));
      const remainingPeace = settle('neutral', 10.01, { _brokenAllyTurn: 14, _peaceTurn: 17 });
      const autoWar = settle('neutral', 10, { _brokenAllyTurn: 14, _peaceTurn: 17 });
      const outsidePenalty = settle('neutral', 10, { _brokenAllyTurn: 13, _peaceTurn: 16 });
      return { emerging, breaking, breakingVassal, remainingPeace, autoWar, outsidePenalty };
    });
    const bilateral = (status, rel, warTurn = null, betrayal = false, suzerain = null) =>
      Array.from({ length: 2 }, () => ({ status, rel, suzerain, warTurn, betrayal }));
    const { emerging, breaking, breakingVassal, remainingPeace, autoWar, outsidePenalty } = outcomes;
    assert.deepEqual(emerging.map(r => r.sides), [bilateral('neutral', 79.94), bilateral('ally', 80.20)]);
    assert.deepEqual(emerging.map(r => r.events), [[], [['truce', 'shu'], ['truce', 'wei']]]);
    assert.deepEqual(breaking.map(r => r.sides), [bilateral('ally', 30.20), bilateral('neutral', 30.14)]);
    assert.deepEqual(breakingVassal.map(r => r.sides), [
      bilateral('vassal', 20.03, null, false, 'wei'), bilateral('neutral', 19.99),
    ]);
    assert.deepEqual(breakingVassal.map(r => r.holder), ['wei', null]);
    assert.deepEqual(remainingPeace.sides, bilateral('neutral', 10.16));
    assert.deepEqual(remainingPeace.warCD, [null, null]);
    assert.equal(remainingPeace.rep, 90);
    assert.deepEqual(autoWar, {
      sides: bilateral('enemy', 9.90, 20, true), events: [['betray', 'shu'], ['warDeclare', 'shu']],
      holder: null, rep: 43, warCD: [15, 15], strength: 'none', hook: -25,
    });
    assert.deepEqual(outsidePenalty, {
      ...autoWar, sides: bilateral('enemy', 9.90, 20), events: [['warDeclare', 'shu']], rep: 78,
    });
    console.log('PASS automatic alliance, independence, deterioration and declaration boundaries', JSON.stringify(outcomes));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
