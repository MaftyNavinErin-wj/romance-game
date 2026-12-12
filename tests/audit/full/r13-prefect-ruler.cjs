'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page, consoleCollector } = await launchGame('prefect-ruler', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = 'shu';
      const city = G.cities.chengdu;
      const ruler = getFactionRuler(fid);
      const officer = G.generals[fid].find(g => g.role !== 'ruler' && !_genDeployed(g.name, fid)).name;
      const run = general => {
        const { executed, skipped } = executeClaudeActions(fid, [{ type: 'set_prefect', city: city.id, general }]);
        return [executed, skipped];
      };
      G.genLoyalty[ruler] = G.loyaltyAccum[ruler] = 98;
      G.genLoyalty[officer] = G.loyaltyAccum[officer] = 70;
      const appointed = run(officer);
      G.turn++;
      const denied = run(ruler);
      const afterDenied = [city.prefect, G.genLoyalty[ruler], G.genLoyalty[officer], hasChangedDutyThisTurn(ruler)];
      const removed = run(null);
      const afterRemoval = [city.prefect, G.genLoyalty[officer]];
      // Clear a ruler's old appointment if a previous game version wrote it.
      G.turn++;
      city.prefect = ruler;
      const clearedLegacy = run(null);
      return { officer, appointed, denied, afterDenied, removed, afterRemoval, clearedLegacy,
        final: city.prefect };
    });
    assert.deepEqual(result, {
      officer: result.officer, appointed: [1, 0], denied: [0, 1],
      afterDenied: [result.officer, 98, 78, false], removed: [1, 0], afterRemoval: [null, 75],
      clearedLegacy: [1, 0], final: null,
    });
    console.log(JSON.stringify(result));
    consoleCollector.assertClean();
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
