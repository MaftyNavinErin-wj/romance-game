'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r25-personnel-pledges', launch, async () => {
    const { assert, click, def, init, isolate } = eventAudit;
    const speculatorTag = '\u6295\u673a';
    const cases = [
      ['gen_restless', 0, 'B1_deploy', -15],
      ['gen_restless', 1, 'B1_office', -10],
      ['gen_restless', 2, null, 0],
      ['defector_test', 0, 'G7_deploy', -12],
      ['defector_test', 1, 'G7_office', -10],
      ['defector_test', 2, null, 0],
    ];
    for (const [id, option, type, penalty] of cases) {
      init();
      isolate(id);
      const event = def(id);
      const ruler = G.generals.wei.find(g => g.role === 'ruler');
      const officers = G.generals.wei.filter(g => g.role !== 'ruler');
      const target = id === 'gen_restless'
        ? officers.find(g => getGenMeta(g.name).values.includes(speculatorTag) &&
          (GEN_TAGS[g.name]?.combat === 'hawk' || getGenMeta(g.name).values.includes('\u91ce\u5fc3')))
        : officers.find(g => g.war < 80);
      assert(Boolean(target), true, 'eligible unassigned officer');
      const name = target.name;
      G.generals.wei = [ruler, target];
      G.genPost = {};
      G.units = [];
      for (const city of Object.values(G.cities)) if (city.fac === 'wei') city.prefect = null;
      G.turn = 130;
      G.genJoinSource[name] = 'capture';
      G.genLoyalty[name] = 60;
      const originalPromises = G._eventPromises.length;
      if (id === 'defector_test') {
        for (const tenure of [5, 121, 120]) {
          G.genJoinTurn[name] = G.turn - tenure;
          assert(event.condition('wei')?.genName, tenure === 120 ? name : undefined, 'tenure ' + tenure);
        }
      }
      G.genJoinTurn[name] = G.turn - 6;
      rollEventsV2();
      assert(G._pendingEvent?.ctx.genName, name, 'officer is offered after six turns');
      if (option === 1) {
        G.cities.ye.prefect = name;
        click(1);
        assert([G._pendingEvent?.ctx.genName, G._eventPromises.length], [name, originalPromises], 'existing office disables pledge');
        G.cities.ye.prefect = null;
      }
      const beforeExp = G.genStatExp[name]?.pol ?? 0;
      const beforeHistory = G.genChronicle[name]?.length ?? 0;
      if (option < 2 || id === 'defector_test') delete G.genLoyalty[name];
      delete G.loyaltyAccum;
      click(option);
      const expected = type ? [{ genName: name, fid: 'wei', type, promisedAt: G.turn, deadline: G.turn + 3, penalty }] : [];
      assert(G._eventPromises.slice(originalPromises), expected, id + ' promise ledger ' + option);
      assert(G.genLoyalty[name], id === 'gen_restless' && option === 2 ? 50 : undefined, 'no fabricated loyalty and speculator loss');
      assert(G.loyaltyAccum, undefined, 'no loyalty accumulator write');
      if (id === 'defector_test') {
        assert((G.genStatExp[name]?.pol ?? 0) - beforeExp, option === 1 ? 30 : 0, 'civil appointment experience');
        assert((G.genChronicle[name]?.length ?? 0) - beforeHistory, option < 2 ? 1 : 0, 'promise personal chronicle');
      }
    }
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
