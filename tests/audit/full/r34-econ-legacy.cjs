'use strict';

const { launchGame, start214ShuDirect } = require('../../visual_common');
const { fail } = require('../economy-case.cjs');

async function main() {
  const { browser, page, consoleCollector } = await launchGame(
    require('node:path').basename(__filename, '.cjs'),
    context => context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' }))
  );
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const w = window;
      const g = G;
      const assert = {
        equal(actual, expected) {
          if (actual !== expected) throw new Error(`Expected ${expected}, got ${actual}`);
        }
      };
      const validResources = JSON.stringify(g.factions.shu.res);
      assert.equal(w.canAffordMat('__missing_faction__', { wood: 1 }), false);
      assert.equal(w.deductMat('__missing_faction__', { wood: 1 }), undefined);
      assert.equal(JSON.stringify(g.factions.shu.res), validResources);
      delete g.genJoinTurn;
      assert.equal(w.seniority('unrecorded', 'shu'), 'founding');
      const faction = g.factions.shu;
      delete faction.ethos;
      w.processFacEthos('shu');
      assert.equal(faction.ethos, undefined);
      return 'missing faction resources and legacy seniority/ethos passed';
    });
    consoleCollector.assertClean();
    console.log(result);
  } finally {
    await browser.close();
  }
}

main().catch(fail);
