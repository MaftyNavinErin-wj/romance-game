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
      const marker = '__missing_city__';
      const city = Object.values(g.cities).find(item => item.fac === 'shu');
      const before = JSON.stringify(g.cities);
      assert.equal(w.isPrefectInFieldUnit({ id: city.id }), false);
      assert.equal(w.isPrefectInFieldUnit({ id: marker, prefect: 'fixture' }), false);
      w.executeMigration(city.id, marker, 0.1);
      assert.equal(w._canBuildTradePost(marker), null);
      w._triggerGentryBetray(marker, 'wu');
      w._applySiegeAftermath(marker, 'wu', 'unknown');
      w._applySiegeAftermath(city.id, 'wu', 'unknown');
      assert.equal(JSON.stringify(g.cities), before);
      return 'missing city, prefect and aftermath preserve the city ledger';
    });
    consoleCollector.assertClean();
    console.log(result);
  } finally {
    await browser.close();
  }
}

main().catch(fail);
