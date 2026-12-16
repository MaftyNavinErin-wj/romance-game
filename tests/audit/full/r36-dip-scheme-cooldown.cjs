'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function main() {
  const { browser, page, consoleCollector } = await launchGame('r36-dip-scheme-cooldown', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(async () => {
      const treasury = G.factions.shu.res;
      const city = Object.values(G.cities).find(current => current.fac === 'wei');
      const victim = G.generals.wei.find(general => general.role !== 'ruler').name;
      const originalRow = G.strategyCD.shu;
      const originalTable = G.strategyCD;
      treasury.gold = 10000;
      city.morale = 70;
      G.genLoyalty[victim] = 80;
      G.diplo['shu-wei'] = { status: 'neutral', rel: 60 };
      G.diplo['wei-shu'] = { status: 'neutral', rel: 60 };
      G.diplo['wei-wu'] = { status: 'neutral', rel: 60 };
      G.diplo['wu-wei'] = { status: 'neutral', rel: 60 };
      const read = () => ({
        gold: treasury.gold,
        morale: city.morale,
        loyalty: G.genLoyalty[victim],
        targetRelation: G.diplo['wei-wu'].rel,
        targetsAtWar: getDiploStatus('wei', 'wu') === 'enemy',
        reveals: G.scoutReveals?.length ?? 0,
        reports: G._pendingEnvoyIntel?.length ?? 0,
      });
      const run = action => {
        const random = Math.random;
        try {
          Math.random = () => 0;
          action();
        } finally {
          Math.random = random;
        }
      };
      const before = read();
      delete G.strategyCD.shu;
      run(() => {
        stratDriveWolf('wei', 'wu');
        stratTwoTigers('wei', 'wu');
        stratSpy('wei', victim);
        stratRumor('wei', city.id);
        stratScout(city.id);
        stratEnvoy('wei');
      });
      const noRow = { ...read(), rowWasCreated: 'shu' in G.strategyCD };
      tickStrategyCDs();
      const rowStillMissing = !('shu' in G.strategyCD);
      delete G.strategyCD;
      tickStrategyCDs();
      const tableStillMissing = !G.strategyCD;
      G.strategyCD = originalTable;
      G.strategyCD.shu = originalRow;
      run(() => stratSpy('shu', victim));
      const selfSpy = { ...read(), cooldown: originalRow.spy };

      run(() => stratRumor('wei', city.id));
      const active = { ...read(), cooldown: originalRow.rumor };
      run(() => stratRumor('wei', city.id));
      const sameTurn = { ...read(), cooldown: originalRow.rumor };

      const turn = G.turn;
      const cooldowns = [];
      let beforeFinalRetry;
      let earlyRetry;
      let finalRetry;
      _fastForward = true;
      try {
        for (let step = 1; step <= 6; step++) {
          await nextTurn();
          cooldowns.push([G.turn - turn, originalRow.rumor]);
          if (step === 5) {
            const before = read();
            run(() => stratRumor(city.fac, city.id));
            earlyRetry = { before, after: read(), cooldown: originalRow.rumor };
          }
        }
        // Take a new baseline after routine income and morale changes from nextTurn.
        city.morale = 70;
        treasury.gold = 10000;
        beforeFinalRetry = read();
        run(() => stratRumor(city.fac, city.id));
        finalRetry = { ...read(), cooldown: originalRow.rumor };
      } finally {
        _fastForward = false;
      }
      return { before, noRow, rowStillMissing, tableStillMissing, selfSpy, active, sameTurn,
        cooldowns, earlyRetry, beforeFinalRetry, finalRetry, cityOwner: city.fac };
    });

    assert.deepEqual(result.noRow, { ...result.before, rowWasCreated: false });
    assert.equal(result.rowStillMissing, true);
    assert.equal(result.tableStillMissing, true);
    assert.deepEqual(result.selfSpy, { ...result.before, cooldown: 0 });
    assert.deepEqual(result.active, { ...result.before, gold: 9400, morale: 50, cooldown: 6 });
    assert.deepEqual(result.sameTurn, result.active);
    assert.deepEqual(result.cooldowns, [[1, 5], [2, 4], [3, 3], [4, 2], [5, 1], [6, 0]]);
    assert.deepEqual(result.earlyRetry.after, result.earlyRetry.before);
    assert.equal(result.earlyRetry.cooldown, 1);
    assert.equal(result.cityOwner, 'wei');
    assert.deepEqual(result.finalRetry, { ...result.beforeFinalRetry, gold: 9400, morale: 50, cooldown: 6 });
    consoleCollector.assertClean();
    console.log('PASS missing scheme cooldown data, self-spy guard, and six-turn rumor cooldown');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
