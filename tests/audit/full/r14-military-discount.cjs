'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r14-military-discount', context => context.route('https://fonts.googleapis.com/**', route =>
    route.fulfill({ contentType: 'text/css', body: '' })));
  try {
    const results = await page.evaluate(() => {
      startAs('wei', '214');
      const city = G.cities.hedong;
      const fac = G.factions.wei;
      for (const peer of Object.values(G.cities)) {
        if (peer.fac === 'wei' && peer !== city) peer.buildQueue = Array.from({ length: 4 }, () => ({ id: 'farm', turnsLeft: 2 }));
      }

      return [
        ['wall', 1119, 1000, 0, true], ['wall', 1120, 999, 0, true], ['wall', 1120, 1000, 0, true],
        ['wall', 1120, 1000, 0, false], ['wall', 1400, 1000, 0, false],
        ['market', 849, 0, 500, true], ['market', 850, 0, 500, true],
      ].map(([building, gold, iron, wood, active]) => {
        const slots = getCityStats(city.tags).slots;
        const fill = Object.keys(BLDS).filter(id => id !== building).slice(0, slots - 1);
        city.buildings = Object.fromEntries(fill.map(id => [id, 3]));
        city.buildings[building] = 1;
        city.buildQueue = [];
        Object.assign(fac.res, { gold, iron, wood });
        G.courtDecrees = [{ fid: 'wei', expiresAt: G.turn + (active ? 1 : 0), buffKey: 'milBuildCost', effectVal: -0.2 }];

        const advertised = getGameState('wei').cities.find(c => c.id === city.id).can.split(',').includes(building);
        const summary = _buildConstraints('wei').includes('1城可建造');
        const { executed, skipped } = executeClaudeActions('wei', [{ type: 'build', city: city.id, building }]);
        const remaining = [fac.res.gold, fac.res.iron, fac.res.wood];
        return { advertised, summary, executed, skipped, remaining, queue: city.buildQueue.map(q => [q.id, q.targetLevel, q.turnsLeft]) };
      });
    });
    const blocked = remaining => ({ advertised: false, summary: false, executed: 0, skipped: 1, remaining, queue: [] });
    const built = (id, turns) => ({ advertised: true, summary: true, executed: 1, skipped: 0,
      remaining: [0, 0, 0], queue: [[id, 2, turns]] });
    assert.deepEqual(results, [
      blocked([1119, 1000, 0]), blocked([1120, 999, 0]), built('wall', 4),
      blocked([1120, 1000, 0]), built('wall', 4), blocked([849, 0, 500]), built('market', 3),
    ]);
    consoleCollector.assertClean();
    console.log('PASS military discount, iron and expiry boundaries in both AI build forecasts and settlement');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
