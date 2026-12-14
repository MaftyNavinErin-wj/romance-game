'use strict';
const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r34-core-accessors');
  try {
    const before = await page.evaluate(() => {
      const materialized = _scenarioMaterialized;
      const wildDefs = G._wildGenDefs;
      _scenarioMaterialized = null;
      delete G._wildGenDefs;
      try { return { playable: isPlayableFaction('shu'), wild: getAllWildGenDefs() }; }
      finally { _scenarioMaterialized = materialized; G._wildGenDefs = wildDefs; }
    });
    assert.deepEqual(before, { playable: false, wild: [] });

    await start214ShuDirect(page);
    const after = await page.evaluate(() => {
      const identity = JSON.stringify(getAllFactionIdentities());
      const wild = getAllWildGenDefs().map(g => g.name);
      setFactionIdentity('missing', 'name', 'unexpected');
      addWildGenDef(null);
      return {
        sameIdentity: identity === JSON.stringify(getAllFactionIdentities()),
        sameWild: JSON.stringify(wild) === JSON.stringify(getAllWildGenDefs().map(g => g.name)),
        wildCount: wild.length,
        playable: isPlayableFaction('shu')
      };
    });
    assert.ok(after.wildCount > 0);
    assert.ok(after.sameIdentity && after.sameWild && after.playable);
    console.log('PASS scenario accessor lifecycle and invalid writes');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });

