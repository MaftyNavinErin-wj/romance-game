'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r39-cooldown-ledger', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({body: ''})));
  try {
    await start214ShuDirect(page);
    const rows = await page.evaluate(async () => {
      const keys = ['driveWolf','twoTigers','spy','rumor','scout','envoy'];
      const sides = ['shu','wei','wu'];
      const read = () => sides.map(fid => keys.map(key => G.strategyCD[fid][key]));
      const original = G.strategyCD;
      // Missing ledgers and empty rows must not prevent the next faction's update.
      delete G.strategyCD;
      tickStrategyCDs();
      G.strategyCD = { wei: null, wu: { scout: 2 } };
      tickStrategyCDs();
      const sparse = G.strategyCD;
      G.strategyCD = original;
      for (const [i, fid] of sides.entries()) {
        keys.forEach((k, j) => { G.strategyCD[fid][k] = (i + j) % 6; });
      }
      const before = read();
      await fastForwardTurns(1);
      const first = read();
      const slot = _serializeG();
      await fastForwardTurns(1);
      const direct = read();
      _deserializeG(slot);
      const restored = read();
      await fastForwardTurns(1);
      return { sparse, before, first, direct, restored, replay: read(), turn: G.turn };
    });
    const reduce = rows => rows.map(row => row.map(n => Math.max(n-1, 0)));
    assert.deepEqual(rows.sparse, { wei:null, wu:{ scout:1 } });
    assert.equal(rows.turn, 3);
    assert.deepEqual(rows.first, reduce(rows.before));
    assert.deepEqual(rows.restored, rows.first);
    assert.deepEqual(rows.direct, reduce(rows.first));
    assert.deepEqual(rows.replay, rows.direct);
    consoleCollector.assertClean();
    console.log('PASS three factions, six cooldowns, save/reload across expiration');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
