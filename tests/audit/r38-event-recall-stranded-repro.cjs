'use strict';

const { auditEvent } = require('./event-branches.cjs');
const { launchGame } = require('../visual_common');

function run(launch = launchGame) {
  return auditEvent('r38-event-recall-stranded-repro', launch, () => {
    const { assert, click, init, isolate } = eventAudit;
    for (const [ownsCity, blocked] of [[false, false], [true, true], [true, false]]) {
      init();
      isolate('gen_overpowered');
      G.turn = 20;
      const general = G.generals.wei.find(g => g.role !== 'ruler' && g.war + g.com > 170 &&
        !getGenMeta(g.name).values?.includes('忠义'));
      const target = G.cities.xiangyang;
      const refuge = G.cities.ye;
      const { q, r } = CITY_MAP[target.id];
      const outside = hexNeighbors(q, r)
        .find(n => !HEX_CITY[hkey(n.col, n.row)] && getHexMoveCost(n.col, n.row, 'light') < 999);
      const unit = createUnit({ fac: 'wei', spawnCityId: refuge.id,
        squads: [{ genName: general.name, type: 'light', troops: 250, maxTroops: 250, morale: 30 }] });
      Object.assign(unit, { hq: outside.col, hr: outside.row, status: 'siege', siegeTarget: target.id,
        _siegeTurnCount: 2, movePath: [target.id], hexPath: [{ col: q, row: r }] });
      G.units = [unit];
      G.genJoinTurn[general.name] = 8;
      G.genLoyalty[general.name] = G.loyaltyAccum[general.name] = 70;

      for (const city of Object.values(G.cities)) {
        if (city.fac === 'wei' && (!ownsCity || city !== refuge)) city.fac = 'shu';
      }
      for (const fid of getScenarioFactions()) G.factions[fid]._eliminated = false;
      checkElimination();
      assert(Boolean(G.factions.wei._eliminated), false, 'the surviving army keeps the faction active without a city');
      const savedTerrain = new Map();
      if (blocked) {
        for (const pos of hexNeighbors(outside.col, outside.row)) {
          const key = hkey(pos.col, pos.row);
          savedTerrain.set(key, HEX_TERRAIN[key]);
          HEX_TERRAIN[key] = 'impassable';
        }
      }
      try {
        const { q: refugeCol, r: refugeRow } = CITY_MAP[refuge.id];
        const pathExists = ownsCity && Boolean(hexAstar(unit.hq, unit.hr, refugeCol, refugeRow, 'light', 'wei'));
        assert(pathExists, ownsCity && !blocked, 'the fixture independently checks reachability with the real pathfinder');
        rollEventsV2();
        assert(G._pendingEvent?.ctx.genName, general.name, 'the recall option is offered to the besieging commander');
        click(1);
        processSiegeDecay();
        assert([G._pendingEvent, unit.siegeTarget, unit._siegeTurnCount, unit.squads[0].morale,
          G.genLoyalty[general.name], G.loyaltyAccum[general.name]],
        [null, null, 0, 22, 65, 65], 'recall settles morale and loyalty once and removes the army from siege processing');
        assert([unit.hq, unit.hr], [outside.col, outside.row], 'choosing recall does not teleport the army');
        if (pathExists) {
          assert([unit.status, unit.movePath, unit.hexPath.at(-1)],
            ['march', [refuge.id], { col: refugeCol, row: refugeRow }], 'a reachable refuge replaces the attack route');
        } else {
          assert([unit.status, unit.movePath, unit.hexPath], ['halt', [], []],
            'without a path, the army halts and discards its former siege order');
        }
      } finally {
        for (const [key, terrain] of savedTerrain) {
          if (terrain === undefined) delete HEX_TERRAIN[key];
          else HEX_TERRAIN[key] = terrain;
        }
      }
    }
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
