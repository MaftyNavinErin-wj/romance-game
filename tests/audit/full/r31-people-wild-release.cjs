'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r31-people-wild-release', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const results = await page.evaluate(() => {
      const fid = 'shu';
      const wild = G.wildPool.find(name => !getGenOrigFac(name));
      const name = wild;
      const initialDef = getWildGenDef(name);
      const faction = G.factions[fid];
      faction.res.gold = 9000;
      const account = () => ({
        roster: Object.keys(G.generals).filter(f => hasFacGen(f, name)),
        pool: G.wildPool.filter(n => n === name).length,
        definition: getWildGenDef(name) === initialDef,
        gold: faction.res.gold, joinTurn: G.genJoinTurn[name],
      });
      const original = Math.random;
      try {
        G.turn = 30;
        Math.random = () => 0;
        recruitWild(name);
        const recruited = account();
        const army = createUnit({ fac: fid, spawnCityId: 'chengdu', squads: [
          { genName: name, troops: 300, maxTroops: 300, morale: 80, type: 'heavy' },
        ] });
        G.units.push(army);
        G.selUnitId = army.id;
        const capturer = getFactionRuler('wei');
        setIntimacy(capturer, name, 0);
        const captured = collectPrisoners([army], 'field', 1, true, []);
        Math.random = () => 0.99;
        const disposition = resolvePrisoners(captured, 'wei', false);
        const released = { ...account(), deployed: G.units.some(u => u.id === army.id),
          selected: G.selUnitId, intimacy: getIntimacy(capturer, name) };
        G.turn++;
        Math.random = () => 0;
        recruitWild(name);
        return { name, recruited, disposition, released, rehired: account() };
      } finally {
        Math.random = original;
      }
    });
    assert.deepEqual(results.recruited, { roster: ['shu'], pool: 0, definition: true, gold: 7500, joinTurn: 30 });
    assert.deepEqual(results.disposition, [{ name: results.name, action: 'release' }]);
    assert.deepEqual(results.released, { ...results.recruited, roster: [], pool: 1,
      deployed: false, selected: null, intimacy: 25 });
    assert.deepEqual(results.rehired, { ...results.recruited, gold: 6000, joinTurn: 31 });
    consoleCollector.assertClean();
    console.log('PASS release to existing wild definition retains a single candidate and supports rehire');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
