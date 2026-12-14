'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r38-event-civic-reputation', launch, () => {
    const { assert, click, init, isolate } = eventAudit;

    for (const legacy of [false, true]) {
      init();
      isolate('scholar_visit');
      const city = G.cities.ye;
      for (const place of Object.values(G.cities)) if (place.fac === 'wei') place.fac = 'wu';
      rollEventsV2();
      assert(G._pendingEvent, null, 'a faction with no cities cannot host the scholar');
      city.fac = 'wei';
      city.popQuality = 73;
      G.factions.wei.res.gold = 49;
      G.reputation.wei = 99;
      rollEventsV2();
      assert(G._pendingEvent?.ctx.city === city, true, 'the only owned city hosts the scholar');
      resolveEventChoice(2);
      assert([G._pendingEvent?.def.id, G.factions.wei.res.gold, G.reputation.wei, G._eventCooldown.scholar_visit],
        ['scholar_visit', 49, 99, undefined], 'a short treasury leaves the farewell open and untouched');
      G.factions.wei.res.gold = 50;
      if (legacy) delete G.reputation;
      click(2);
      assert([G.factions.wei.res.gold, G.reputation.wei, city.popQuality, G._eventCooldown.scholar_visit],
        [0, legacy ? 48 : 100, 73, 8], 'the farewell spends exactly fifty and only changes reputation');
      assert(G.reputation.shu, 80, 'the fallback preserves the other standard faction reputations');
    }

    for (const legacy of [false, true]) {
      init();
      isolate('refugee_influx');
      G.turn = 18;
      const city = G.cities.ye;
      for (const place of Object.values(G.cities)) if (place.fac === 'wei' && place !== city) place.fac = 'wu';
      city.pop = 15000;
      city.morale = 99;
      G.reputation.wei = 1;
      G._cityChangeLog = [{ cityId: city.id, from: 'rebel', to: 'wei', turn: 18 }];
      rollEventsV2();
      assert(G._pendingEvent, null, 'taking a rebel city does not generate refugees');
      G._cityChangeLog = [{ cityId: city.id, from: 'shu', to: 'wei', turn: 17 }];
      rollEventsV2();
      assert(G._pendingEvent?.ctx.city === city, true, 'a qualifying recent conquest routes refugees to an owned city');
      if (legacy) delete G.reputation;
      click(1);
      assert([city.pop, city.morale, G.reputation.wei, G._eventCooldown.refugee_influx],
        [15000, 100, legacy ? 43 : 0, 6], 'closing the gates keeps population and bounds reputation and morale');
    }
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
