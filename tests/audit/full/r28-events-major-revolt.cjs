'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r28-events-major-revolt', launch, async () => {
    const { assert, init } = eventAudit;
    init('caocao', '190');
    const city = G.cities.luoyang;
    const owner = city.fac;
    const officer = G.generals[owner].find(g => g.role !== 'ruler');
    const roster = G.generals[owner];
    const ruler = roster.find(g => g.role === 'ruler');
    const rulerPrevious = G.loyaltyAccum[ruler.name];
    delete G.loyaltyAccum[officer.name];
    delete G.genLoyalty[officer.name];
    delete G._cityChangeLog;
    const unit = createUnit({ fac: owner, spawnCityId: city.id,
      squads: [{ genName: officer.name, type: 'light', troops: 250, maxTroops: 250, morale: 39 }] });
    G.units = [unit];
    unit.status = 'halt';
    for (const c of Object.values(G.cities)) {
      if (c !== city && c.fac === owner) c.fac = 'liuyan';
      c.morale = 50;
    }
    Object.assign(city, { garrison: 0, morale: 10, majorRebellionCooldown: 0 });
    checkRebellions();
    assert([city.fac, city.morale, city.prefect, city._supplyRestoreTurns, city.majorRebellionCooldown],
      ['rebel', 30, null, SUPPLY_CITY_RESTORE_TURNS, 10], 'rebel transfer clears administration and supply');
    assert(G._cityChangeLog, [{ turn: G.turn, cityId: city.id, from: owner, to: 'rebel' }], 'missing change log reinitialized');
    assert([G.loyaltyAccum[officer.name], G.loyaltyAccum[ruler.name], unit.status, getUnitTroops(unit)],
      [77, rulerPrevious, 'halt', 250], 'loyalty fallback and unit with no refuge');
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
