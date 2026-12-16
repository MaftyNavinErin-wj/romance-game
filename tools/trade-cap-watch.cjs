'use strict';

// node tools/trade-cap-watch.cjs
// Observe trade receipts and the next settlement. No assumption about the intended cap policy.
const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../tests/visual_common');

async function check(start, buy) {
  const { browser, page, consoleCollector } = await launchGame('trade-cap-' + start + '-' + buy);
  try {
    await start214ShuViaClicks(page);
    const offer = await page.evaluate(start => {
      for (const id of ['shu-wu', 'wu-shu']) {
        Object.assign(G.diplo[id], { status: 'neutral', rel: 50, _actedThisTurn: false });
      }
      Object.assign(G.factions.shu.res, { gold: 2000, wood: start });
      Math.random = () => 0.99;
      const settle = processFacEconomy;
      processFacEconomy = function(...args) {
        const before = G.factions.shu.res.wood;
        const result = settle(...args);
        window.tradeSample = { before, after: G.factions.shu.res.wood };
        return result;
      };
      switchTab('dip');
      return _getTradeOffers('wu').find(o => o.res === 'wood');
    }, start);
    const button = page.locator(`button[onclick="diploTrade('wu','wood')"]`);
    const title = await button.getAttribute('title', { timeout: 5000 });
    assert.ok(title.includes(String(offer.qty)));
    if (buy) await button.click({ timeout: 5000 });
    const receipt = await page.evaluate(() => ({
      gold: G.factions.shu.res.gold, wood: G.factions.shu.res.wood,
      turn: G.turn, cooldown: G._tradeCD?.shu_wu ?? null, rel: G.diplo['shu-wu'].rel,
    }));
    assert.equal(receipt.gold, 2000 - (buy ? offer.cost : 0));
    assert.equal(receipt.wood, start + (buy ? offer.qty : 0));
    assert.equal(receipt.cooldown, buy ? receipt.turn + 9 : null);
    await page.locator('#btnTurn').click({ timeout: 5000 });
    await page.waitForFunction(() => window.tradeSample, null, { timeout: 10000 });
    const settlement = await page.evaluate(() => window.tradeSample);
    assert.equal(settlement.before, receipt.wood);
    assert.deepEqual(consoleCollector.issues.filter(i => !i.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
    console.log(JSON.stringify({ start, buy, title, receipt, settlement }));
    return settlement.after;
  } finally { await browser.close(); }
}

(async () => {
  for (const start of [100, 99998, 99999]) {
    const without = await check(start, false);
    const withPurchase = await check(start, true);
    console.log('wood delta after settlement', start, withPurchase - without);
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
