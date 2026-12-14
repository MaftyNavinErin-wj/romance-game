'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r31-events-cooldown', launch, () => {
    const { assert, click, init } = eventAudit;

    init();
    delete G._eventCooldown;
    delete G._eventCatCooldown;
    processEventCooldowns();
    assert([G._eventCooldown, G._eventCatCooldown], [{}, {}], 'turn starts with empty legacy cooldown ledgers');
    G._eventCooldown = { drought: 1, plague: 2 };
    G._eventCatCooldown = { disaster: 1, personnel: 2 };
    processEventCooldowns();
    assert([G._eventCooldown, G._eventCatCooldown], [{ plague: 1 }, { personnel: 1 }],
      'turn deletes expired cooldowns and preserves those with a turn left');

    init();
    const owned = Object.values(G.cities).filter(city => city.fac === 'wei');
    if (owned.length < 15) {
      const conquests = Object.values(G.cities).filter(city => city.fac !== 'wei').slice(0, 15 - owned.length);
      conquests.forEach(city => { city.fac = 'wei'; });
    }
    for (const fid of getScenarioFactions()) G.factions[fid]._eliminated = fid !== 'wei';
    Math.random = () => 0.99;
    G.factions.wei.ethos.mandate = 0;
    G.turn = 22;
    delete G._eventCooldown;
    delete G._eventCatCooldown;
    delete G._eventQueue;
    rollEventsV2();
    assert([G._pendingEvent?.def.id, G._eventCooldown, G._eventCatCooldown, G._eventQueue],
      ['bronze_tower', {}, {}, []], 'first historical event can open from an absent legacy event state');

    delete G._eventCooldown;
    delete G._eventCatCooldown;
    delete G._eventFired;
    click(2);
    assert([G._pendingEvent, G._eventCooldown, G._eventCatCooldown, G._eventFired],
      [null, { bronze_tower: 9999 }, { story: EVENT_CAT_COOLDOWN }, { bronze_tower: 22 }],
      'selecting an option recreates the ledgers at settlement');
    G._eventCooldown.bronze_tower = 1;
    G._eventCatCooldown.story = 1;
    processEventCooldowns();
    rollEventsV2();
    assert([G._pendingEvent, G._eventCooldown, G._eventCatCooldown, G._eventFired],
      [null, {}, {}, { bronze_tower: 22 }], 'a consumed story cannot reopen after both cooldowns expire');
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
