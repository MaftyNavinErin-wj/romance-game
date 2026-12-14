'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r34-ma-experience', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const unit = { exp: 7, level: 2, squads: [{ type: 'light', troops: 1000 }] };
      const before = JSON.stringify(unit);
      const noGain = [addUnitExp(unit, 0), addUnitExp(unit, -4)];
      applyBattleExp(null);
      const unchanged = JSON.stringify(unit) === before;
      const defaultLevel = getInitLevel(null);
      const unknownCost = calcRecruitCost(G.playerFac, 'audit-missing', 1000);
      const ownThreat = _aiCalcThreat(G.playerFac, G.playerFac);
      const missingTech = getAvailableTechs('audit-missing');
      return { noGain, unchanged, defaultLevel, unknownCost, ownThreat, missingTech };
    });
    assert.deepEqual(result, { noGain: [0, 0], unchanged: true, defaultLevel: 5, unknownCost: 0, ownThreat: 0, missingTech: [] });
    consoleCollector.assertClean();
    console.log('PASS r34-ma-experience', JSON.stringify(result));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
