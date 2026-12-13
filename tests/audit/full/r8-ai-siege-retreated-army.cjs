'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r8-ai-siege-retreated-army');
  try {
    const state = await page.evaluate(() => {
      startAs('caocao', '190');
      const city = G.cities.nanyang;
      Object.assign(city, { fac: 'yuanshu', garrison: 5000, morale: 100, siegeDecay: 1 });
      const { q, r } = CITY_MAP[city.id];
      const neighbor = hexNeighbors(q, r).find(point => !isWaterHex(point.col, point.row)
        && !HEX_CITY[hkey(point.col, point.row)]);
      const makeBesieger = (id, troopCount) => ({
        id, fac: 'dongzhuo', hq: neighbor.col, hr: neighbor.row, status: 'siege',
        siegeTarget: city.id, _siegeTurnCount: 1, level: 2,
        squads: [{ genName: null, type: 'heavy', troops: troopCount, maxTroops: troopCount, morale: 80 }],
        hexPath: [], movePath: [],
      });
      const first = makeBesieger('first', 1600);
      const second = makeBesieger('second', 1600);
      G.units = [first, second];
      for (const key of ['dongzhuo-yuanshu', 'yuanshu-dongzhuo']) G.diplo[key].status = 'enemy';
      Math.random = () => 0.5;
      aiDoSiege('dongzhuo');
      const defeat = {
        owner: city.fac,
        reports: _battleReports.map(report => ({ won: report.atkWins, annihilated: report.annihilated })),
        status: [first.status, second.status],
        targets: [first.siegeTarget, second.siegeTarget],
        survivors: G.units.map(unit => unit.id),
      };
      // Model a second force that has already moved on to a new order during settlement.
      const active=makeBesieger('active',1600);
      const reassigned=makeBesieger('reassigned',1600);
      G.units=[active,reassigned];
      city.siegeDecay=1;
      const resolve=resolveSiegeBattle;
      resolveSiegeBattle=()=>{
        Object.assign(reassigned,{status:'march',siegeTarget:null});
        return null;
      };
      try {aiDoSiege('dongzhuo');} finally {resolveSiegeBattle=resolve;}
      const preserved=reassigned.status;
      city.fac = 'dongzhuo';
      const inside = Object.assign(makeBesieger('inside', 1600), { hq: q, hr: r });
      const outside = makeBesieger('outside', 1600);
      G.units = [inside, outside];
      aiDoSiege('dongzhuo');
      return { preserved, defeat, friendly: {
        status: [inside.status, outside.status], targets: [inside.siegeTarget, outside.siegeTarget],
        positions: [getUnitNodeId(inside), getUnitNodeId(outside)], reports: _battleReports.length,
      } };
    });
    assert.deepEqual(state, {
      preserved:'march',
      defeat: {
        owner: 'yuanshu', reports: [{ won: false, annihilated: false }],
        status: ['halt', 'halt'], targets: [null, null], survivors: ['first', 'second'],
      },
      friendly: { status: ['garrison', 'halt'], targets: [null, null], positions: ['nanyang', null], reports: 1 },
    });
    console.log('AI siege defeat: both surviving besiegers stay halted after clearing siege targets');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
