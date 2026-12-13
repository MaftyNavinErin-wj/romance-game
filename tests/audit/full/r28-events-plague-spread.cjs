'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r28-events-plague-spread', launch, async () => {
    const { assert, init, isolate } = eventAudit;
    init();
    const disease = eventAudit.def('plague');
    isolate('plague');
    G.seasonIdx = SEASONS.indexOf(disease.season[0]);
    const source = G.cities.ye;
    const receiver = G.cities.xuchang;
    const encumbered = G.cities.luoyang;
    const legacyMissing = 'missing-destination';
    const cities = Object.values(G.cities);
    for (const c of cities) { c.fac = 'rebel'; delete c._plague; }
    source.fac = 'wei';
    source.buildings.clinic = 0;
    Object.assign(source, { pop: 10000, morale: 50, popQuality: 40 });
    rollEventsV2();
    assert(G._pendingEvent?.ctx.city.id, source.id, 'plague chosen by real roll');
    eventAudit.click(2);
    assert([source.pop, source.morale, source.popQuality, source._plague?.hopsLeft], [9200, 35, 25, 2], 'origin opts out of containment');
    ensureCityNeighbors();
    G._cityNeighbors[source.id] = [encumbered.id, legacyMissing];
    G.turn++;
    processPlagueSpreads();
    assert([source._plague, encumbered._plague], [undefined, undefined], 'source clears even without an eligible target');
    const expected = [
      { fid: 'wu', clinic: 1, aggression: 0.3, gold: 300, pop: 9600, finalGold: 0, supportDelta: 3 },
      { fid: 'wu', clinic: 0, aggression: 0.6, gold: 150, pop: 9200, finalGold: 0, supportDelta: 0 },
      { fid: 'wu', clinic: 0, aggression: 0.6, gold: 149, pop: 9200, finalGold: 149, supportDelta: 0 },
      { fid: 'wei', clinic: 1, aggression: 0.3, gold: 300, pop: 9600, finalGold: 300, supportDelta: 0 },
    ];
    for (const row of expected) {
      receiver.fac = row.fid;
      receiver.buildings.clinic = row.clinic;
      Object.assign(receiver, { pop: 10000, morale: 50, popQuality: 40 });
      receiver.counties.forEach(c => { c.loyalty = 50; });
      receiver.gentry = _aggregateGentry(receiver);
      const initialSupport = receiver.gentry;
      delete receiver._plague;
      const res = G.factions[row.fid].res;
      res.gold = row.gold;
      const personality = _scenarioMaterialized.aiPersonalities[row.fid];
      const aggression = personality.diploAggro;
      personality.diploAggro = row.aggression;
      try {
        source._plague = { turn: G.turn, hopsLeft: 2 };
        G._cityNeighbors[source.id] = [encumbered.id, receiver.id, legacyMissing];
        G.turn++;
        processPlagueSpreads();
        assert([receiver.pop, receiver.morale, receiver.popQuality, res.gold, receiver.gentry],
          [row.pop, 35, 25, row.finalGold, initialSupport + row.supportDelta], 'spread and spend ' + JSON.stringify(row));
        assert([source._plague, receiver._plague], [undefined, { turn: G.turn, hopsLeft: 1 }], 'single spread spends one hop');
      } finally {
        personality.diploAggro = aggression;
      }
    }
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
