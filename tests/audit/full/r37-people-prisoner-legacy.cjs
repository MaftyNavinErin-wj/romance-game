'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r37-people-prisoner-legacy', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const fixture = await page.evaluate(() => {
      const name = '夏侯惇';
      const companion = '夏侯渊';
      const capturer = getFactionRuler('shu');
      const unit = createUnit({ fac: 'wei', spawnCityId: 'luoyang', squads: [[name, 181], [companion, 257]]
        .map(([genName, troops]) => ({ genName, troops, maxTroops: troops, type: 'heavy', morale: 80 })) });
      G.units.push(unit);
      G.cities.luoyang.prefect = name;
      G.factions.wei.strategist = name;
      G.genPost[name] = ALL_POSTS[0].name;
      G.genLoyalty[name] = 100;
      setIntimacy(capturer, name, 0);
      delete G.generals.shu;
      delete G.recruitableGens;
      delete G.loyaltyAccum;
      delete G.genChronicle[name];
      delete G.genMerit;
      delete G.genFactionMod;
      delete G.genFactionModLog;

      const random = Math.random;
      try {
        Math.random = () => 0.99;
        const released = resolvePrisoners([name], 'shu', false);
        const afterRelease = {
          oldRoster: hasFacGen('wei', name), newRosterExists: Object.hasOwn(G.generals, 'shu'),
          offices: [G.cities.luoyang.prefect, G.factions.wei.strategist, G.genPost[name]],
          squads: unit.squads.map(s => [s.genName, s.troops]),
          affinity: getIntimacy(capturer, name),
        };
        // Restore the missing chronicle entry for the separate surrender path.
        delete G.genChronicle[name];
        Math.random = () => 0;
        const surrendered = resolvePrisoners([name], 'shu', false);
        const newMember = G.generals.shu?.find(g => g.name === name);
        return { name, companion, released, afterRelease, surrendered, afterSurrender: {
          oldRoster: hasFacGen('wei', name), newRoster: G.generals.shu?.map(g => g.name),
          mapped: GEN_MAP[name] === newMember, source: G.genJoinSource[name], joined: G.genJoinTurn[name],
          loyalty: G.genLoyalty[name],
          offices: [G.cities.luoyang.prefect, G.factions.wei.strategist, G.genPost[name] ?? null],
          squads: unit.squads.map(s => [s.genName, s.troops]),
          optionalLedgers: ['recruitableGens', 'loyaltyAccum', 'genMerit', 'genFactionMod', 'genFactionModLog']
            .map(key => Object.hasOwn(G, key)),
          chronicle: G.genChronicle[name]?.map(entry => entry.text),
        }, originalPost: afterRelease.offices[2], turn: G.turn };
      } finally {
        Math.random = random;
      }
    });
    assert.equal(typeof fixture.originalPost, 'string');
    assert.deepEqual(fixture.released, [{ name: fixture.name, action: 'release' }]);
    assert.deepEqual(fixture.afterRelease, {
      oldRoster: true, newRosterExists: false, offices: [fixture.name, fixture.name, fixture.originalPost],
      squads: [[fixture.name, 181], [fixture.companion, 257]], affinity: 0,
    });
    assert.deepEqual(fixture.surrendered, [{ name: fixture.name, action: 'surrender' }]);
    assert.deepEqual(fixture.afterSurrender, {
      oldRoster: false, newRoster: [fixture.name], mapped: true, source: 'capture', joined: fixture.turn,
      loyalty: 49, offices: [null, null, null], squads: [[fixture.companion, 257]],
      optionalLedgers: [false, false, false, false, false], chronicle: ['兵败被俘，归降蜀汉，另谋新主。'],
    });
    consoleCollector.assertClean();
    console.log('PASS AI release and surrender with a missing receiving roster and optional personnel ledgers');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
