'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r34-ma-disband', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = G.playerFac;
      const fac = G.factions[fid];
      const source = G.units.find(u => u.fac === fid);
      G.units = ['a', 'b'].map(id => ({
        ...structuredClone(source), id, status: 'halt', level: 1,
        squads: [{ ...source.squads[0], troops: 1000, maxTroops: 1000 }],
      }));
      const gold = 100000;
      fac.res.gold = gold;
      fac._salaryDebtTurns = 3;
      const original = G.units;
      aiDoDisband(fid);
      const retained = original === G.units && G.units.length === 2;
      const money = fac.res.gold;
      fac.res.gold = 0;
      aiDoDisband(fid);
      return { retained, money, survivors: G.units.map(u => u.id) };
    });
    assert.deepEqual(result, { retained: true, money: 100000, survivors: ['b'] });
    consoleCollector.assertClean();
    console.log('PASS r34-ma-disband', JSON.stringify(result));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
