'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r25-rebellion-blocked-spawn', launch, async () => {
    const { assert, init } = eventAudit;
    init();
    const city = G.cities.ye;
    const { q, r } = CITY_MAP[city.id];
    const [obstacle] = hexNeighbors(q, r);
    HEX_TERRAIN[hkey(obstacle.col, obstacle.row)] = 'impassable';
    const legal = hexNeighbors(q, r).filter(n => getHexMoveCost(n.col, n.row, 'light') < 999);
    for (const other of Object.values(G.cities)) other.morale = 55;
    Object.assign(city, { fac: 'wei', pop: 100000, garrison: 300, morale: 30, minorRebellionCooldown: 0 });
    const blockers = legal.map(n => ({ fac: 'wei', hq: n.col, hr: n.row, squads: [] }));
    G.units = blockers.slice();
    checkRebellions();
    assert([G.units.length, city.fac, city.morale, city.minorRebellionCooldown], [blockers.length, 'wei', 30, 0], 'all exits blocked');
    const empty = legal[0];
    G.units.shift();
    checkRebellions();
    const spawned = G.units.at(-1);
    assert([spawned.fac, spawned.hq, spawned.hr, spawned.rebelOrigin, getUnitTroops(spawned)],
      ['rebel', empty.col, empty.row, city.id, 400], 'only vacant legal exit');
    assert([city.fac, city.morale, city.minorRebellionCooldown], ['wei', 32, 3], 'minor revolt stop and cooldown');
    checkRebellions();
    assert([G.units.filter(u => u.fac === 'rebel').length, city.minorRebellionCooldown], [1, 2], 'cooldown suppresses repeat');
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
