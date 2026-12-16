'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r25-personnel-conflict', launch, async () => {
    const { assert, click, def, init, isolate } = eventAudit;
    const cases = [
      { index: 0, intimacy: -45, gold: 99, loyalty: [undefined, undefined], final: [undefined, undefined], intimacyDelta: 0 },
      { index: 1, intimacy: -45, gold: 99, loyalty: [undefined, undefined], final: [undefined, undefined], intimacyDelta: 0 },
      { index: 2, intimacy: -51, gold: 100, loyalty: [undefined, undefined], final: [undefined, undefined], intimacyDelta: 5 },
      { index: 2, intimacy: -50, gold: 100, loyalty: [undefined, undefined], final: [undefined, undefined], intimacyDelta: 10 },
      { index: 0, intimacy: -45, gold: 99, loyalty: [98, 4], final: [100, 0], intimacyDelta: 0 },
      { index: 1, intimacy: -45, gold: 99, loyalty: [4, 98], final: [0, 100], intimacyDelta: 0 },
    ];
    for (const row of cases) {
      init();
      isolate('gen_conflict');
      const definition = def('gen_conflict');
      const gens = G.generals.wei.filter(g => g.role !== 'ruler');
      const { name: a } = gens.find(g => GEN_TAGS[g.name]?.combat === 'hawk');
      const { name: b } = gens.find(g => GEN_TAGS[g.name]?.combat === 'dove');
      G.units = [{ fac: 'wei', squads: [{ genName: a, troops: 100 }, { genName: b, troops: 100 }] }];
      G.genPost = {};
      for (const city of Object.values(G.cities)) city.prefect = null;
      setIntimacy(a, b, row.intimacy);
      assert(definition.condition('wei'), false, 'conflict requires office');
      G.cities.ye.prefect = a;
      assert(definition.condition('wei'), { genA: a, genB: b, intimacy: row.intimacy }, 'hawk and dove qualify');
      const res = G.factions.wei.res;
      res.gold = row.gold;
      assert(definition.aiChoose({ fid: 'wei' }), row.gold < 100 ? 0 : 2, 'AI mediation cash threshold');
      rollEventsV2();
      assert(G._pendingEvent?.def.id, 'gen_conflict', 'conflict reaches the decision modal');
      if (row.gold < 100) {
        click(2);
        assert([res.gold, G._pendingEvent?.def.id], [row.gold, 'gen_conflict'], 'disabled mediation keeps event open');
      }
      [a, b].forEach((name, i) => {
        if (row.loyalty[i] === undefined) delete G.genLoyalty[name];
        else G.genLoyalty[name] = row.loyalty[i];
      });
      delete G.loyaltyAccum;
      click(row.index);
      assert([G.genLoyalty[a], G.genLoyalty[b]], row.final, 'event loyalty and clamps');
      assert(G.loyaltyAccum, undefined, 'optional accumulator stays absent');
      assert([res.gold, getIntimacy(a, b)], [row.gold - (row.index === 2 ? 100 : 0), row.intimacy + row.intimacyDelta], 'gold and relationship');
      assert(G._eventCooldown.gen_conflict, 18, 'selected option starts cooldown');
    }
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
