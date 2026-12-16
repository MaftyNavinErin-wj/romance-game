'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r34-ma-siege', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = G.playerFac;
      const attacker = structuredClone(G.units.find(u => u.fac === fid));
      const city = Object.values(G.cities).find(c => c.fac !== fid && CITY_MAP[c.id]);
      const target = CITY_MAP[city.id];
      city.garrison = 0;
      attacker.hq = target.q;
      attacker.hr = target.r;
      attacker.status = 'siege';
      attacker.siegeTarget = city.id;
      attacker._siegeTurnCount = 7;
      attacker._aiHaltTurn = 1;
      G.units = [attacker];
      _aiTrySiege(attacker, city.id, fid);
      const preserved = attacker.status === 'siege' && attacker.siegeTarget === city.id &&
        attacker._siegeTurnCount === 7 && !('_aiHaltTurn' in attacker);
      const missingCity = _aiEstimateSiegeWinRate([], 'audit-missing');
      G.units = [];
      const stalemate = _aiEstimateSiegeWinRate([], city.id);
      return { preserved, missingCity, stalemate };
    });
    assert.deepEqual(result, { preserved: true, missingCity: 0, stalemate: 0.5 });
    consoleCollector.assertClean();
    console.log('PASS r34-ma-siege', JSON.stringify(result));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

