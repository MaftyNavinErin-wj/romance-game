'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r9-rebels');
  try {
    await setup(page, 'field');
    const result = await page.evaluate(() => {
      const { player, enemy } = window.battleAudit;
      const city = G.cities.shangyong;
      const cityHex = CITY_MAP[city.id];
      const originalRandom = Math.random;
      const makeAttacker = siege => ({
        ...player, status: siege ? 'siege' : 'halt', siegeTarget: siege ? city.id : null,
        squads: [{ ...player.squads[0], type: siege ? 'siege' : 'heavy', troops: 14000,
          maxTroops: 14000, morale: 100 }],
      });
      function makeRebel() {
        _triggerMinorRebellion(city);
        const unit = G.units.at(-1);
        if (unit.fac !== 'rebel') throw new Error('Minor rebellion did not spawn');
        Object.assign(unit.squads[0], { troops: 50, maxTroops: 50 });
        return unit;
      }
      function snapshot(report, target, name) {
        return {
          won: report.atkWins, troops: report.defTroops, lost: report.defLost,
          remaining: getUnitTroops(target), wounded: isGenWounded(name),
          dead: G.deadGenerals?.has(name) ?? false,
          inWildPool: G.wildPool.includes(name),
          prisoners: (G._pendingPrisoners ?? []).map(entry => entry.name),
          deaths: report.deathReports,
        };
      }

      try {
        Math.random = () => 0.01;
        const rebellions = [];
        for (let i = 0; i < 2; i++) {
          const attacker = makeAttacker(false);
          G.units = [attacker];
          G._pendingPrisoners = [];
          const rebel = makeRebel();
          const name = rebel.squads[0].genName;
          const report = resolveBattle([attacker], [rebel], 'plain');
          // Releasing a prisoner follows the same relocation path used after AI capture.
          for (const entry of G._pendingPrisoners) releaseGen(entry.name, entry.capturerFid);
          rebellions.push(snapshot(report, rebel, name));
        }

        const officers = [];
        for (let i = 0; i < 2; i++) {
          const attacker = makeAttacker(false);
          const name = '马谡';
          const defender = { ...enemy, squads: [{ ...enemy.squads[0], genName: name,
            troops: 50, maxTroops: 50 }] };
          G.units = [attacker, defender];
          G._pendingPrisoners = [];
          officers.push(snapshot(resolveBattle([attacker], [defender], 'plain'), defender, name));
        }

        const attacker = makeAttacker(true);
        G.units = [attacker];
        G._pendingPrisoners = [];
        const rebel = makeRebel();
        Object.assign(rebel, { hq: cityHex.q, hr: cityHex.r, status: 'garrison' });
        Object.assign(city, { fac: 'rebel', garrison: 50, morale: 10, siegeDecay: 1 });

        // This draw skips the field capture (< 40%), fails breakout and enters the city capture roll (< 70%).
        Math.random = () => 0.5;
        const siege = resolveSiegeBattle([attacker], [rebel], city, city.name);
        return { rebellions, officers,
          siege: { ...snapshot(siege, rebel, rebel.squads[0].genName),
            owner: city.fac, breakout: siege.breakoutReports, onMap: G.units.includes(rebel) } };
      } finally {
        Math.random = originalRandom;
      }
    });
    const anonymous = { won: true, troops: 50, lost: 50, remaining: 0, wounded: false,
      dead: false, inWildPool: false, prisoners: [], deaths: [] };
    assert.deepEqual(result.rebellions, [anonymous, anonymous]);
    assert.deepEqual(result.officers, [
      { ...anonymous, wounded: true, prisoners: ['马谡'] },
      { ...anonymous, wounded: true, dead: true, deaths: ['马谡'] },
    ]);
    assert.deepEqual(result.siege, { ...anonymous, troops: 100, lost: 100, owner: 'wei', deaths: undefined,
      breakout: [{ name: '叛军', success: false, lossRate: 100 }], onMap: false });
    console.log('PASS anonymous rebels take troop losses without officer casualties or capture, including city breakout');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
