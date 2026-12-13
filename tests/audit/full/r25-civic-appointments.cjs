'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r25-civic-appointments', launch, async () => {
    const { assert, click, def, init, isolate, show } = eventAudit;
    init();
    const fid = 'wei';
    const cities = Object.values(G.cities);
    const offer = def('gentry_offer');
    const unrest = def('gentry_unrest');
    const city = cities.find(c => c.fac === fid && STATE_TO_GENTRY_FAC[CITY_TO_STATE[c.id]]);
    const offMap = cities.find(c => c.fac === 'wu');
    const state = CITY_TO_STATE[offMap.id];
    delete CITY_TO_STATE[offMap.id];
    assert(Boolean(city && offMap), true, 'known gentry region and imported unmapped city');
    const prefect = G.generals[fid].find(g => g.role !== 'ruler' && !_isLocalGentryForCity(g.name, city.id));
    assert(Boolean(prefect), true, 'nonlocal existing prefect available');
    for (const c of cities) { c.gentry = 50; c.prefect = null; }
    offMap.fac = fid;
    offMap.gentry = 80;
    assert(offer.condition(fid), false, 'high support without a gentry region');
    offMap.gentry = 20;
    const validRoster = G.generals[fid];
    const transported = G.generals.wu.find(g => g.role !== 'ruler');
    const ownGold = G.factions[fid].res;
    ownGold.gold = 300;
    city.counties.forEach(c => { c.loyalty = 60; });
    city.gentry = _aggregateGentry(city);
    city.prefect = prefect.name;
    G.genLoyalty[prefect.name] = 3;
    show('gentry_offer', { city, facLabel: 'local officials', localGentryGens: [] });
    click(0);
    assert([ownGold.gold, G.genLoyalty[prefect.name], G.loyaltyAccum[prefect.name]], [800, 0, 0], 'offer pays and floors nonlocal prefect loyalty');
    const after = city.gentry;
    assert(after > 60, true, 'offer applies county support');
    delete G.genLoyalty[prefect.name];
    delete G.loyaltyAccum;
    show('gentry_offer', { city, facLabel: 'local officials', localGentryGens: [] });
    click(0);
    assert([ownGold.gold, G.genLoyalty[prefect.name], G.loyaltyAccum], [1300, undefined, undefined], 'offer tolerates missing loyalty fields');
    G.loyaltyAccum = {};
    for (const id of ['gentry_offer', 'gentry_unrest']) {
      const offerEvent = show(id, { city, facLabel: 'local officials', localGentryGens: [transported] });
      assert(Boolean(offerEvent.def.choices(offerEvent.ctx)[1].disabled), false, id + ' stale list offers candidate');
      const before = [ownGold.gold, city.gentry, city.prefect];
      click(1);
      assert([ownGold.gold, city.gentry, city.prefect], before, id + ' rejects appointment of nonmember');
    }
    assert(unrest.condition(fid), false, 'unrest skips low support without affiliated region');
    CITY_TO_STATE[offMap.id] = state;
    G.generals[fid] = validRoster.filter(g => g.role === 'ruler' || GEN_TAGS[g.name]?.origin === 'humble');
    city.prefect = null;
    G.genPost = {};
    const complaint = def('humble_complaint');
    assert(G.generals[fid].filter(g => g.role !== 'ruler').length >= 3, true, 'three idle humble officers');
    assert(complaint.condition(fid), false, 'no appointed class to complain about');
    const humbles = G.generals[fid].filter(g => g.role !== 'ruler').slice(0, 3);
    const leader = humbles[0].name;
    isolate('humble_complaint');
    reserveDutyChange(fid, leader);
    const initial = Object.fromEntries(humbles.map(g => [g.name, 60]));
    G.genLoyalty = { ...G.genLoyalty, ...initial };
    const beforeSupport = city.gentry;
    show('humble_complaint', { complainerName: leader, humbleNoOffice: humbles });
    click(0);
    assert([G.genLoyalty[leader], G.genPost[leader], G._eventPromises.at(-1)?.type, city.gentry],
      [78, undefined, 'C3_office', beforeSupport - 3], 'same-turn duty blocks appointment and creates pledge');
    for (const index of [1, 2]) {
      delete G.genLoyalty[leader];
      delete G.loyaltyAccum;
      G.genLoyalty[humbles[1].name] = 3;
      show('humble_complaint', { complainerName: leader, humbleNoOffice: humbles });
      click(index);
      assert([G.genLoyalty[leader], G.genLoyalty[humbles[1].name]], [undefined, index === 1 ? 5 : 0], 'alternate loyalty choices');
    }

    for (const index of [0, 1, 2, 3]) {
      init('wu');
      const pressure = def('gentry_pressure');
      const roster = G.generals.wu;
      const named = new Set(['\u9646\u900a', '\u987e\u96cd', '\u5168\u742e', '\u6731\u6853', '\u9a86\u7edf']);
      G.generals.wu = roster.filter(g => g.role === 'ruler' || named.has(g.name));
      G.genPost = {};
      G.units = [];
      for (const c of Object.values(G.cities)) if (c.fac === 'wu') c.prefect = null;
      G.turn = 3;
      let proposal = pressure.condition('wu');
      assert(Boolean(proposal), true, 'three idle officers from an influential gentry faction');
      const blocked = G.generals.wu.find(g => g.name === proposal.noOfficeGens[0]);
      G.cities.jianye.prefect = blocked.name;
      G.turn++;
      const reduced = pressure.condition('wu');
      assert(!reduced || !reduced.noOfficeGens.includes(blocked.name), true, 'incumbent prefect is excluded from request');
      G.cities.jianye.prefect = null;
      G.turn++;
      proposal = pressure.condition('wu');
      assert(Boolean(proposal), true, 'request returns after leaving prefecture');
      const [primary, ...others] = proposal.noOfficeGens;
      const ruling = G.generals.wu.find(g => g.role === 'ruler');
      const humble = roster.find(g => !named.has(g.name) && g.role !== 'ruler' && GEN_TAGS[g.name]?.origin === 'humble');
      G.generals.wu.push(humble);
      G.genLoyalty[ruling.name] = 60;
      G.genLoyalty[humble.name] = 60;
      G.genLoyalty[primary] = 60;
      others.forEach(name => { G.genLoyalty[name] = 60; });
      if (index < 2) {
        // All tier-three seats have holders. The selection must use promises instead.
        const slots = getPostSlots('wu');
        const seats = slots.mil[0] + slots.civ[0];
        const posts = [...MIL_POSTS.tier3, ...CIV_POSTS.tier3];
        const distinct = new Set([primary, ruling.name, ...others]);
        const fillers = roster.filter(g => !distinct.has(g.name)).slice(0, seats);
        assert(fillers.length, seats, 'players can fill every ordinary office');
        G.generals.wu = [ruling, ...G.generals.wu.filter(g => distinct.has(g.name) && g !== ruling), ...fillers];
        fillers.forEach((gen, i) => { G.genPost[gen.name] = posts[i].name; });
        delete G.genLoyalty[primary];
        delete G.loyaltyAccum;
      }
      if (index === 2) {
        delete G.genLoyalty[others[0]];
        delete G.loyaltyAccum;
      }
      if (index === 3) delete G._factionLoyaltyDecay;
      show('gentry_pressure', proposal);
      click(index);
      assert(G.genLoyalty[ruling.name], 60, 'gentry bargaining excludes ruler');
      if (index < 2) {
        assert([G.genLoyalty[primary], G._eventPromises.map(p => [p.genName, p.type, p.penalty])],
          [undefined, (index === 0 ? proposal.noOfficeGens : [primary]).map(name => [name, 'C2_office', index === 0 ? -8 : -5])],
          'full offices create promises without fabricating loyalty');
        assert(G.genLoyalty[others[1]], index === 0 ? 70 : 55, 'other petitioners receive chosen settlement');
      } else if (index === 2) {
        assert([G.genLoyalty[primary], G.genLoyalty[others[0]], G.genLoyalty[humble.name]], [55, undefined, 63], 'refusal distinguishes affected factions');
      } else {
        const decayKey = proposal.facId + '_wu';
        assert(G._factionLoyaltyDecay[decayKey], { perTurn: -0.3, remaining: 12 }, 'declining petition starts twelve-turn decay');
        const after = calcLoyaltyDelta(primary, 'wu').total;
        delete G._factionLoyaltyDecay[decayKey];
        const without = calcLoyaltyDelta(primary, 'wu').total;
        assert(Number((after - without).toFixed(2)), -0.3, 'next loyalty calculation consumes the decay');
      }
    }
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
