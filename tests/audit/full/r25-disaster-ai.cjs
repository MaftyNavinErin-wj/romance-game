'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r25-disaster-ai', launch, async () => {
    const { assert, def, init, isolate } = eventAudit;
    const rows = [
      ['drought', definition => definition.season[0], city => CITY_MAP[city.id].r < 19, [850, 10000, 38, 400]],
      ['plague', definition => definition.season[0], () => true, [1000, 9200, 35, 400]],
      ['flood', definition => definition.season[0], city => CITY_MAP[city.id].r > 27, [900, 10000, 42, 400]],
    ];
    for (const [id, season, eligible, expected] of rows) {
      init();
      const event = def(id);
      G.seasonIdx = SEASONS.indexOf(season(event));
      isolate(id);
      const cpu = 'wu';
      G.factions[cpu]._eliminated = false;
      const personality = _scenarioMaterialized.aiPersonalities[cpu];
      const aggression = personality.diploAggro;
      personality.diploAggro = 0.8;
      try {
        const cities = Object.values(G.cities);
        const city = cities.find(eligible);
        for (const candidate of cities) candidate.fac = 'rebel';
        assert(event.condition(cpu), false, id + ' no eligible city');
        city.fac = cpu;
        city.buildings.clinic = 0;
        Object.assign(city, { storage: 1000, pop: 10000, morale: 50, popQuality: 40 });
        G.factions[cpu].res.gold = 400;
        assert(event.condition(cpu)?.city, city, id + ' target');
        rollEventsV2();
        assert([city.storage, city.pop, city.morale, G.factions[cpu].res.gold], expected, id + ' treasury and city');
        assert(G._eventCooldown[id], 12, id + ' cooldown');
        assert(G._pendingEvent, null, id + ' remains an AI event');
        if (id === 'plague') assert(city._plague, { turn: G.turn, hopsLeft: 2 }, 'plague source');
      } finally {
        personality.diploAggro = aggression;
      }
    }
    init();
    isolate('horse_trader');
    const buyer = G.factions.wu;
    buyer._eliminated = false;
    buyer.res.gold = 1500;
    buyer.res.horses = 199;
    G.factions.wei.res.horses = 200;
    assert(def('horse_trader').condition('rebel'), false, 'horses excluded from rebel market');
    rollEventsV2();
    assert([buyer.res.gold, buyer.res.horses, G._pendingEvent], [700, 349, null], 'large AI purchase');
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
