'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch=launchGame) {
  const { browser, page } = await launch('camp-relief');
  try {
    await start214ShuDirect(page);
    const results = await page.evaluate(() => {
      const city = G.cities.xuchang;
      const { q, r } = CITY_MAP[city.id];
      const neighbor = hexNeighbors(q, r).find(({ col, row }) => !isWaterHex(col, row) && !HEX_CITY[hkey(col, row)]);
      const unit = (id, fac, pos, status, troops, genName) => ({
        id, fac, hq: pos.col, hr: pos.row, status, level: 1,
        squads: [{ genName, type: 'heavy', troops, maxTroops: troops, morale: 80 }],
        hexPath: [], movePath: [], campMobilizeTurns: 0,
      });
      const atCity = { col: q, row: r };
      const read = u => ({ status: u.status, node: getUnitNodeId(u),
        movePath: [...u.movePath], hexPath: [...u.hexPath], mobilizing: u.campMobilizeTurns });
      function settle(mode, kind) {
        city.fac = kind === 'home' ? 'wei' : kind === 'ownCamp' ? 'wu' : 'rebel';
        const defenderInCity = kind === 'foreignCamp' || kind === 'ownCamp';
        const attacker = unit('attacker', 'wei', defenderInCity ? neighbor : atCity,
          kind === 'evacuation' ? 'garrison' : 'halt', 14000, '许褚');
        const defender = unit('defender', 'wu', defenderInCity ? atCity : neighbor,
          'camp', 50, defenderInCity ? null : '甘宁');
        if (defenderInCity) {
          defender._retreatedThisTurn = true;
          defender.campMobilizeTurns = 2;
        }
        G.units = [attacker, defender];
        if (kind === 'evacuation') {
          city.fac = 'wei';
          _triggerMajorRebellion(city);
        }
        Math.random = () => 0.01;
        const before = read(attacker);
        const report = resolveCampBattle([attacker], [defender], mode, city.name, false);
        return { owner: city.fac, won: report.atkWins, raidSuccess: report.raidSuccess,
          before, after: read(attacker), defender: read(defender) };
      }
      return ['assault', 'raid'].map(mode => ({ mode, cases: Object.fromEntries(
        ['evacuation', 'foreign', 'home', 'foreignCamp', 'ownCamp'].map(kind => [kind, settle(mode, kind)]),
      ) }));
    });
    for (const { mode, cases } of results) {
      console.log(mode, JSON.stringify(cases));
      for (const result of Object.values(cases)) {
        assert.equal(result.won, true);
        if (mode === 'raid') assert.equal(result.raidSuccess, true);
      }
      const { evacuation, foreign, home, foreignCamp, ownCamp } = cases;
      assert.equal(evacuation.owner, 'rebel');
      assert.equal(evacuation.before.status, 'march');
      assert.equal(evacuation.before.node, 'xuchang');
      assert.ok(evacuation.before.hexPath.length > 0);
      assert.deepEqual(evacuation.after, evacuation.before, 'combat victory keeps the prescribed evacuation');
      assert.equal(foreign.after.status, 'halt');
      assert.deepEqual(foreign.after.movePath, []);
      assert.equal(home.after.status, 'garrison');
      assert.deepEqual(home.after.movePath, ['xuchang']);
      assert.equal(foreignCamp.defender.node, 'xuchang');
      assert.equal(foreignCamp.defender.status, 'halt');
      assert.equal(foreignCamp.defender.mobilizing, 0);
      assert.equal(ownCamp.defender.node, 'xuchang');
      assert.equal(ownCamp.defender.status, 'garrison');
      assert.equal(ownCamp.defender.mobilizing, 0);
    }
    console.log('PASS camp assault and raid preserve evacuation and city ownership');
  } finally {
    await browser.close();
  }
}
module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
