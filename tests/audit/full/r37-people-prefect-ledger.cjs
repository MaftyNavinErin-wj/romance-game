'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r37-people-prefect-ledger', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const fixture = await page.evaluate(() => {
      const city = G.cities.chengdu;
      const name = '赵云';
      city.prefect = null;
      delete G.genLoyalty[name];
      G.loyaltyAccum[name] = 47.5;
      const preview = getPrefectAppointmentLoyaltyGain(name);
      const appointed = setPrefect(city.id, name);
      clearPrefectByGen(null);
      const beforeTurn = {
        prefect: city.prefect,
        loyaltyExists: Object.hasOwn(G.genLoyalty, name),
        accumulated: G.loyaltyAccum[name],
        sameTurnRemoval: setPrefect(city.id, null),
      };
      return { name, preview, appointed, beforeTurn, turn: G.turn };
    });
    assert.equal(fixture.preview, 0);
    assert.equal(fixture.appointed, true);
    assert.deepEqual(fixture.beforeTurn, {
      prefect: fixture.name, loyaltyExists: false, accumulated: 47.5, sameTurnRemoval: false,
    });

    await page.locator('#btnTurn').click();
    await page.waitForFunction(turn => G.turn === turn + 1 && !document.getElementById('btnTurn').disabled, fixture.turn);
    const afterTurn = await page.evaluate(name => {
      const city = G.cities.chengdu;
      const before = [city.prefect, G.genLoyalty[name], G.loyaltyAccum[name]];
      const removed = setPrefect(city.id, null);
      return { before, removed, after: [city.prefect, G.genLoyalty[name], G.loyaltyAccum[name]] };
    }, fixture.name);
    assert.equal(afterTurn.before[0], fixture.name);
    assert.ok(Number.isFinite(afterTurn.before[1]));
    assert.ok(Number.isFinite(afterTurn.before[2]));
    assert.equal(afterTurn.removed, true);
    assert.deepEqual(afterTurn.after, [null, Math.round(afterTurn.before[2] - 3), afterTurn.before[2] - 3]);

    consoleCollector.assertClean();
    console.log('PASS prefect guards preserve missing display loyalty and release the dismissal lock after a turn');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
