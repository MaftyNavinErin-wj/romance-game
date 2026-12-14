'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r38-event-gentry-response', launch, () => {
    const { assert, click, init, isolate } = eventAudit;

    for (const aggressiveness of [0.6, 0.61]) {
      init('wu');
      isolate('gentry_offer');
      const city = G.cities.jianye;
      const local = G.generals.wu.find(g => g.role !== 'ruler' && _isLocalGentryForCity(g.name, city.id));
      G.generals.wu = G.generals.wu.filter(g => g.role === 'ruler' || g === local);
      G.genPost = {};
      G.units = [];
      for (const owned of Object.values(G.cities).filter(c => c.fac === 'wu')) owned.gentry = 50;
      city.prefect = local.name;
      for (const county of city.counties) county.loyalty = 72;
      city.gentry = 72;
      G.factions.wu.res.gold = 100;
      rollEventsV2();
      assert([G._pendingEvent?.ctx.city === city, G._pendingEvent?.ctx.localGentryGens.length],
        [true, 0], 'the local prefect lends influence while leaving no vacant candidate');
      eventAudit.close();
      const personality = getAiPersonality('wu');
      const before = personality.diploAggro;
      _fastForward = true;
      personality.diploAggro = aggressiveness;
      try {
        rollEventsV2();
        assert([G._pendingEvent, G.factions.wu.res.gold, city.gentry < 72, city.prefect,
          G._eventCooldown.gentry_offer],
        [null, aggressiveness === 0.6 ? 600 : 100, aggressiveness > 0.6, local.name, 18],
        'automatic player choice at 0.6 accepts the subsidy while a higher value declines it');
      } finally {
        _fastForward = false;
        personality.diploAggro = before;
      }
    }

    for (const option of [0, 1, 2]) {
      init('wu');
      isolate('gentry_pressure');
      const roster = G.generals.wu;
      const names = ['陆逊', '顾雍', '全琮', '朱桓', '骆统'];
      const humble = roster.find(g => g.role !== 'ruler' && GEN_TAGS[g.name]?.origin === 'humble');
      G.generals.wu = roster.filter(g => g.role === 'ruler' || names.includes(g.name));
      G.genPost = {};
      G.units = [];
      for (const city of Object.values(G.cities)) if (city.fac === 'wu') city.prefect = null;
      G.turn = 3;
      const courtOfficers = G.generals.wu.filter(g => g.role !== 'ruler');
      courtOfficers.slice(0, 3).forEach((g, i) => { G.genPost[g.name] = CIV_POSTS.tier3[i].name; });
      rollEventsV2();
      assert(G._pendingEvent, null, 'an influential faction with at most two idle members cannot press for promotion');
      G.genPost = {};
      G.turn++;
      rollEventsV2();
      const proposed = G._pendingEvent?.ctx.noOfficeGens;
      assert(proposed?.length, 3, 'three eligible petitioners arrive after offices are cleared');
      G.generals.wu.push(humble);
      delete G.genLoyalty[humble.name];
      G.loyaltyAccum[humble.name] = 60;
      G.genLoyalty[proposed[0]] = 60;
      click(option);
      assert([G.genLoyalty[humble.name], G.loyaltyAccum[humble.name], G._eventCooldown.gentry_pressure],
        [undefined, option === 1 ? 60 : undefined, 24],
        'batch and faction suppression do not invent missing humble loyalty, while the single appointment only affects petitioners');
      if (option === 2) assert(G.genLoyalty[proposed[0]], 55, 'pressing faction loses five loyalty');
      else assert(G.genLoyalty[proposed[0]] >= (option === 0 ? 70 : 68), true, 'selected petitioner gains loyalty');
    }

    for (const legacy of [false, true]) {
      init();
      isolate('humble_complaint');
      const humble = G.generals.wei.filter(g => g.role !== 'ruler' && GEN_TAGS[g.name]?.origin === 'humble').slice(0, 3);
      const incumbent = G.generals.wei.find(g => g.role !== 'ruler' && GEN_TAGS[g.name]?.origin === 'gentry');
      const city = G.cities.ye;
      G.generals.wei = [...G.generals.wei.filter(g => g.role === 'ruler'), ...humble, incumbent];
      G.genPost = {};
      for (const place of Object.values(G.cities)) place.prefect = null;
      rollEventsV2();
      assert(G._pendingEvent, null, 'no incumbent offices means no case for class grievance');
      city.prefect = incumbent.name;
      city.gentry = 60;
      for (const county of city.counties) county.loyalty = 60;
      rollEventsV2();
      const name = G._pendingEvent?.ctx.complainerName;
      assert(name, humble[0].name, 'a court dominated by gentry offices triggers a grievance');
      reserveDutyChange('wei', name);
      G.genLoyalty[name] = 60;
      G.genLoyalty[humble[1].name] = 60;
      if (legacy) {
        delete G.genLoyalty[name];
        delete G.loyaltyAccum;
      }
      click(0);
      assert([G.genLoyalty[name], G.genLoyalty[humble[1].name], G.loyaltyAccum?.[humble[1].name], city.gentry,
        G._eventPromises.at(-1)?.type, G._eventPromises.at(-1)?.genName],
      [legacy ? undefined : 78, 63, legacy ? undefined : 63, 57, 'C3_office', name],
      'same-turn duty block keeps a named pledge and still settles county support and group loyalty');
    }
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
