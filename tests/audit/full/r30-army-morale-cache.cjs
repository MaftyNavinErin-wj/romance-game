'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r30-army-morale-cache');
  try {
    await start214ShuDirect(page);
    const warm = await page.evaluate(() => {
      function army(fac, spawnCityId, ...generals) {
        return createUnit({ fac, spawnCityId, squads: generals.map(genName =>
          ({ genName, type: 'heavy', troops: 1000, maxTroops: 1000, morale: 75 })) });
      }
      const main = army('shu', 'chengdu', '赵云', '王平');
      const duplicate = army('shu', 'chengdu', '王平');
      const enemy = army('wei', 'xuchang', '曹仁');
      G.units = [main, duplicate, enemy];
      const first = _getDeployedGensForMorale();
      G.units = [main];
      const cached = _getDeployedGensForMorale();
      backToTitle();
      return { isSet: first instanceof Set, names: [...first].sort(), reused: first === cached };
    });
    assert.deepEqual(warm, { isSet: true, names: ['曹仁', '王平', '赵云'], reused: true });

    await start214ShuDirect(page);
    const cold = await page.evaluate(() => {
      G.units = [createUnit({ fac: 'shu', spawnCityId: 'chengdu', squads: [
        { genName: '张飞', type: 'heavy', troops: 1000, maxTroops: 1000, morale: 75 },
      ] })];
      return [..._getDeployedGensForMorale()];
    });
    assert.deepEqual(cold, ['张飞']);
    assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
    console.log('PASS legacy morale-cache helper: nested squads, deduplication, reuse and title reset');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
