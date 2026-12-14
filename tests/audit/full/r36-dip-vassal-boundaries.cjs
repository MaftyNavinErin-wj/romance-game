'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function main() {
  const { browser, page, consoleCollector } = await launchGame('r36-dip-vassal-boundaries', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const home = 'shu';
      const other = 'wei';
      const treasury = G.factions[other].res;
      const forward = `${home}-${other}`;
      const reverse = `${other}-${home}`;
      const forwardCd = `_diploCD_${home}_${other}`;
      const reverseCd = `_diploCD_${other}_${home}`;
      const random = Math.random;
      const read = () => ({
        pair: [G.diplo[forward] ?? null, G.diplo[reverse] ?? null],
        pending: _pendingVassalOffer ?? null,
        cooldowns: [G[forwardCd] ?? 0, G[reverseCd] ?? 0],
        independenceCooldown: (G._vassalIndepCD_shu ?? G.turn) - G.turn,
        acted: Boolean(G._diploActed_shu),
      });
      const stage = (fraction, relation, withReverse = true) => {
        G.diplo = {};
        for (const a of getScenarioFactions()) {
          for (const b of getScenarioFactions().filter(id => id !== a)) {
            G.diplo[`${a}-${b}`] = { status: 'neutral', rel: 60 };
          }
          if (a !== home) G[`_diploCD_${home}_${a}`] = a === other ? 0 : 1;
        }
        G.diplo[forward].rel = relation;
        if (withReverse) G.diplo[reverse].rel = relation;
        else delete G.diplo[reverse];
        G[reverseCd] = 0;
        _pendingVassalOffer = null;
        delete G._diploActed_shu;
        delete G._vassalIndepCD_shu;
        treasury.gold = 0;
        treasury.gold = Math.ceil(500 * (powerIndex(home) / fraction - powerIndex(other)));
        return powerIndex(home) / powerIndex(other);
      };
      const submit = (fraction, relation, fast, withReverse = true) => {
        const ratio = stage(fraction, relation, withReverse);
        const rolls = relation < 20 ? [0.9999, 0] : [0];
        Math.random = () => rolls.shift() ?? 0;
        _fastForward = fast;
        aiDoDiplo(home);
        return { ratio, ...structuredClone(read()) };
      };
      const independence = (fraction, roll) => {
        const ratio = stage(fraction, 50, false);
        _setVassalStatus(home, other);
        const before = structuredClone(read());
        Math.random = () => roll;
        requestVassalIndependence(other);
        return { ratio, before, after: read() };
      };
      try {
        const tooStrong = submit(0.151, 60, true);
        const tooLowRelation = submit(0.149, 19, true);
        const interactive = submit(0.149, 60, false);
        const fastForward = submit(0.149, 60, true, false);
        const modestVassal = independence(0.101, 0.6);
        const weakVassal = independence(0.099, 0.6);
        return { tooStrong, tooLowRelation, interactive, fastForward, modestVassal, weakVassal,
          absentPower: powerIndex('missing-faction') };
      } finally {
        Math.random = random;
        _fastForward = false;
        _pendingVassalOffer = null;
      }
    });

    const neutral = rel => ({ status: 'neutral', rel });
    const vassal = rel => ({ status: 'vassal', rel, suzerain: 'wei' });
    assert.ok(result.tooStrong.ratio > 0.15);
    assert.ok(result.interactive.ratio < 0.15);
    assert.ok(result.tooLowRelation.ratio < 0.15);
    assert.deepEqual(result.tooStrong.pair, [neutral(60), neutral(60)]);
    assert.deepEqual(result.tooLowRelation.pair, [neutral(19), neutral(19)]);
    for (const sample of [result.tooStrong, result.tooLowRelation]) {
      assert.equal(sample.pending, null);
      assert.deepEqual(sample.cooldowns, [0, 0]);
    }
    assert.deepEqual(result.interactive.pending, { vassal: 'shu', suzerain: 'wei', type: 'aiForced' });
    assert.deepEqual(result.interactive.pair, [neutral(60), neutral(60)]);
    assert.deepEqual(result.interactive.cooldowns, [0, 0]);
    assert.equal(result.fastForward.pending, null);
    assert.deepEqual(result.fastForward.pair, [vassal(60), null]);
    assert.deepEqual(result.fastForward.cooldowns, [10, 10]);
    assert.ok(result.modestVassal.ratio > 0.1);
    assert.ok(result.weakVassal.ratio < 0.1);
    for (const sample of [result.modestVassal, result.weakVassal]) {
      assert.deepEqual(sample.before.pair, [vassal(50), null]);
      assert.equal(sample.before.acted, false);
      assert.equal(sample.after.acted, true);
      assert.equal(sample.after.independenceCooldown, 12);
    }
    assert.deepEqual(result.modestVassal.after.pair, [vassal(42), null]);
    assert.deepEqual(result.weakVassal.after.pair, [neutral(45), null]);
    assert.equal(result.absentPower, 1);
    consoleCollector.assertClean();
    console.log('PASS vassal submission strength/relation guards, queued versus fast-forward settlement, and independence odds');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
