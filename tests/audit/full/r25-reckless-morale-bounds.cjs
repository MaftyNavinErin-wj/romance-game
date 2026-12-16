'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r25-reckless-morale-bounds', launch, () => {
    const { assert, click, init, isolate } = eventAudit;
    const cases = [
      [0, [3, 0]],
      [1, [4, 0]],
      [100, [100, 97]],
      [undefined, [53, 47]],
    ];
    for (const [morale, finalMorale] of cases) {
      for (const option of [0, 1]) {
        init();
        isolate('reckless_trouble');
        const city = G.cities.ye;
        const prefect = G.generals.wei.find(g => g.role !== 'ruler' && GEN_TAGS[g.name]?.temperament === 'reckless');
        for (const c of Object.values(G.cities)) c.prefect = null;
        Object.assign(city, { morale, prefect: prefect.name });
        city.counties.forEach(county => { county.loyalty = 50; });
        city.gentry = _aggregateGentry(city);
        G.genLoyalty[prefect.name] = 60;
        G.units = [];
        const res = G.factions.wei.res;
        res.gold = 300;
        rollEventsV2();
        assert([G._pendingEvent?.def.id, G._pendingEvent?.ctx.cityId], ['reckless_trouble', 'ye'], 'valid prefect event');
        click(option);
        const expected = option === 0 ? [100, 50, 55] : [300, 45, 65];
        assert([city.morale, res.gold, city.gentry, G.genLoyalty[prefect.name]], [finalMorale[option], ...expected],
          'treasury and city for option ' + option + ', initial morale ' + morale);
      }
    }
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
