'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r9-relief');
  try {
    const results = await page.evaluate(() => {
      startAs('caocao', '190');
      Math.random = () => 0.5;
      const city = G.cities.hanzhong;
      const { q, r } = CITY_MAP[city.id];
      const neighbor = hexNeighbors(q, r).find(({ col, row }) => !isWaterHex(col, row) &&
        !HEX_CITY[hkey(col, row)] && getHexMoveCost(col, row, 'heavy') < 999);
      const army = (id, fac, point, status, troops, name) => ({
        id, fac, hq: point.col, hr: point.row, status, level: 1,
        squads: [{ genName: name, type: 'heavy', troops, maxTroops: troops, morale: 80 }],
        hexPath: [], movePath: [],
      });
      const cityPoint = { col: q, row: r };

      function settle(owner, status, { inField = false, evacuate = false, camp = false } = {}) {
        city.fac = owner;
        const winner = army('winner', 'dongzhuo', inField ? neighbor : cityPoint, status, 14000, '张辽');
        const loser = army('loser', 'rebel', camp ? cityPoint : neighbor, camp ? 'camp' : 'halt', 50, '叛军');
        if (camp) {
          // A damaged camp on an owned city hex must obey city ownership when destroyed.
          loser.fac = 'liuyan';
          loser.squads[0].genName = null;
          loser._retreatedThisTurn = true;
          loser.campMobilizeTurns = 2;
        }
        if (status === 'siege') winner.siegeTarget = city.id;
        G.units = [winner, loser];
        if (evacuate) _triggerMajorRebellion(city);
        const before = { status: winner.status, movePath: [...winner.movePath], hexPath: [...winner.hexPath] };
        _resolveBattleEngagement([winner], [loser], city.name, null);
        const report = _battleReports.at(-1);
        return { before, won: report.atkWins, annihilated: report.annihilated, owner: city.fac,
          status: winner.status, movePath: winner.movePath, hexPath: winner.hexPath,
          siegeTarget: winner.siegeTarget ?? null, node: getUnitNodeId(winner),
          brokenCamp: camp ? { status: loser.status, mobilizing: loser.campMobilizeTurns } : null };
      }

      const evacuation = settle('dongzhuo', 'garrison', { evacuate: true });
      const hostile = settle('rebel', 'halt');
      const home = settle('dongzhuo', 'halt');
      const field = settle('dongzhuo', 'halt', { inField: true });
      const siege = settle('rebel', 'siege');
      const foreignCamp = settle('dongzhuo', 'halt', { inField: true, camp: true });
      const ownCamp = settle('liuyan', 'halt', { inField: true, camp: true });
      return { evacuation, hostile, home, field, siege, foreignCamp, ownCamp };
    });

    for (const outcome of Object.values(results)) {
      assert.equal(outcome.won, true);
      assert.equal(outcome.annihilated, true);
    }
    const { evacuation, hostile, home, field, siege, foreignCamp, ownCamp } = results;
    assert.equal(evacuation.owner, 'rebel');
    assert.equal(evacuation.node, 'hanzhong');
    assert.equal(evacuation.before.status, 'march');
    assert.ok(evacuation.before.hexPath.length > 0);
    assert.equal(evacuation.status, 'march');
    assert.deepEqual(evacuation.movePath, evacuation.before.movePath);
    assert.deepEqual(evacuation.hexPath, evacuation.before.hexPath);
    assert.equal(hostile.status, 'halt');
    assert.equal(hostile.node, 'hanzhong');
    assert.deepEqual(hostile.movePath, []);
    assert.equal(home.status, 'garrison');
    assert.deepEqual(home.movePath, ['hanzhong']);
    assert.equal(field.status, 'halt');
    assert.equal(field.node, null);
    assert.equal(siege.status, 'siege');
    assert.equal(siege.siegeTarget, 'hanzhong');
    assert.deepEqual(foreignCamp.brokenCamp, { status: 'halt', mobilizing: 0 });
    assert.deepEqual(ownCamp.brokenCamp, { status: 'garrison', mobilizing: 0 });
    console.log('PASS relief victory preserves evacuation, ownership, siege and broken-camp state');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
