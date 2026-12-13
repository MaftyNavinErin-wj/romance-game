'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r8-siege-arriving-garrison');
  try {
    await setup(page, 'siege');
    const state = await page.evaluate(() => {
      const { player } = window.battleAudit;
      const city = G.cities.shangyong;
      const { q, r } = CITY_MAP[city.id];
      const exit = hexNeighbors(q, r).find(point => !isWaterHex(point.col, point.row)
        && !HEX_CITY[hkey(point.col, point.row)]);
      Object.assign(city, { garrison: 50, morale: 10, siegeDecay: 1 });
      Object.assign(player, { status: 'siege', siegeTarget: city.id });
      Object.assign(player.squads[0], { type: 'siege', troops: 14000, maxTroops: 14000, morale: 100 });

      const makeDefender = (name, troops) => Object.assign(createUnit({ fac: city.fac, spawnCityId: city.id,
        squads: [{ genName: name, troops, maxTroops: troops, morale: 30, type: 'heavy' }],
      }), { hq: q, hr: r, status: 'garrison', mobilizingTurns: 0 });
      const departing = makeDefender('马谡', 700);
      const arriving = makeDefender('魏延', 300);
      G.units = [player, departing];
      const queued = { playerSide: [player], enemySide: [departing],
        siegeBattle: true, siegeCity: city, siegeDefFac: city.fac, playerIsAttacker: true, nodeLabel: city.name };
      Object.assign(departing, { hq: exit.col, hr: exit.row, status: 'halt' });
      G.units.push(arriving);

      Math.random = () => 0.5;
      const owner=city.fac;
      city.fac='wu';
      const stale=refreshBattleConfirm({...queued});
      city.fac=owner;
      const fresh=refreshBattleConfirm({...queued});
      autoResolvePendingBattle(queued);
      const report = _battleReports.at(-1);
      return {
        stale, fresh, owner: city.fac, won: report.atkWins, startingDefenders: report.defTroops,
        breakoutNames: report.breakoutReports.map(entry => entry.name),
        departing: getUnitTroops(departing),
        hostileGarrison: G.units.some(unit => unit.status === 'garrison' &&
          getUnitNodeId(unit) === city.id && unit.fac !== city.fac),
      };
    });
    assert.deepEqual(state, {
      stale:false, fresh:true, owner: 'wei', won: true, startingDefenders: 350,
      breakoutNames: ['魏延'], departing: 700, hostileGarrison: false,
    });
    console.log('Siege confirmation: replacement defender fights and handles breakout, departed unit is untouched');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
