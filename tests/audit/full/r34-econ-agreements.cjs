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
      for (const pair of ['shu-wu', 'wu-shu']) {
        Object.assign(g.diplo[pair], { status: 'neutral', rel: 60 });
      }
      delete g._tradeAgreements;
      w._cleanTradeAgreements();
      w.cancelTradeAgreement('wu');
      assert.equal(g._tradeAgreements, undefined);
      assert.equal(g.diplo['shu-wu'].rel, 60);
      const cost = w.eval('TRADE_AGR_COST');
      g.factions.shu.res.gold = cost * 2;
      w.diploTradeAgreement('wu');
      assert.equal(g.factions.shu.res.gold, cost);
      assert.equal(w.hasTradeAgreement('shu', 'wu'), true);
      assert.equal(g._tradeAgreements[0].since, g.turn);
      assert.equal(g.diplo['shu-wu'].rel, 65);
      delete g._tradeAgreements;
      g.factions.wu.res.gold = cost * 2;
      w.Math.random = () => 0;
      w.aiDoTradeAgreement('wu');
      assert.equal(g.factions.wu.res.gold, cost);
      assert.equal(w.hasTradeAgreement('shu', 'wu'), true);
      assert.equal(g.diplo['shu-wu'].rel, 70);
      return 'trade agreement legacy list and gold ledger passed';
    });
    consoleCollector.assertClean();
    console.log(result);
  } finally {
    await browser.close();
  }
}

main().catch(fail);
