'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r31-events-gentry', launch, () => {
    const { assert, click, init, isolate } = eventAudit;

    // With no local officers to appoint, silent resolution must fall back to the remaining choice.
    for (const [gold, restored] of [[400, false], [399, false], [399, true]]) {
      init();
      isolate('gentry_unrest');
      const city = G.cities.ye;
      const cityFaction = STATE_TO_GENTRY_FAC[CITY_TO_STATE[city.id]];
      for (const place of Object.values(G.cities)) {
        if (place.fac === 'wei') place.gentry = 50;
      }
      G.generals.wei = G.generals.wei.filter(g => {
        const tags = GEN_TAGS[g.name];
        return g.role === 'ruler' || tags?.origin !== 'gentry' || tags.clique ||
          STATE_TO_GENTRY_FAC[tags.state] !== cityFaction;
      });
      Object.assign(city, { prefect: null, gentry: 30, morale: 70, garrison: 750, pop: 10000 });
      city.counties.forEach(county => { county.loyalty = 30; });
      const stock = G.factions.wei.res;
      stock.gold = gold;
      G.turn = 30;
      _fastForward = true;
      rollEventsV2();
      assert(G._eventCooldown.gentry_unrest, undefined, 'support at 30 prevents an unrest offer');
      city.gentry = 29;
      city.counties.forEach(county => { county.loyalty = 29; });
      rollEventsV2();
      assert([G._pendingEvent, G._eventCooldown.gentry_unrest], [null, 24], 'unrest resolved silently');
      if (gold === 400) {
        assert([stock.gold, city.gentry, city.morale, G._eventPromises.length],
          [0, 44, 75, 0], 'exact funding pays for immediate repairs with no riot milestone');
        continue;
      }

      assert([stock.gold, city.gentry, city.morale, G._eventPromises.length,
        G._eventPromises[0]?.type, G._eventPromises[0]?.deadline],
      [399, 29, 70, 1, 'C4_unrest', 36], 'short funding and ineligible appointment defer unrest');
      _fastForward = false;
      G.turn = 37;
      if (restored) changeCityGentry(city, 1);
      checkEventPromises();
      if (restored) {
        assert([city.gentry, city.garrison, city.morale, city.pop, G._eventPromises.length, G._pendingEvent],
          [30, 750, 70, 10000, 0, null], 'recovery to the boundary cancels the riot');
      } else {
        assert([city.gentry, city.garrison, city.morale, city.pop, G._eventPromises.length, G._pendingEvent?.def.id],
          [0, 0, 45, 9500, 0, '_c4_riot'], 'unrecovered city pays riot damages once');
        click(0);
      }
    }
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
