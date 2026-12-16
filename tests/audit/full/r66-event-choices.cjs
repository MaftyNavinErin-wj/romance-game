'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r66-event-choices', launch, () => {
    const { assert, click, def, init, isolate } = eventAudit;

    for (const roll of [0.35, 0.34]) {
      init();
      isolate('flood_siege');
      G.seasonIdx = SEASONS.indexOf('夏');
      const city = G.cities.xiangyang;
      const army = G.units.find(unit => unit.fac === 'wei');
      Object.assign(army, { status: 'siege', siegeTarget: city.id });
      Object.assign(city, { fac: 'shu', pop: 10000, morale: 40, siegeDecay: 0 });
      Math.random = () => roll;
      rollEventsV2();
      assert(G._pendingEvent?.def.id, roll < 0.35 ? 'flood_siege' : undefined,
        'a historical riverside siege rolls below its exact probability threshold');
      if (roll === 0.35) continue;
      _deserializeG(_serializeG());
      assert(G._pendingEvent?.ctx.unitId, army.id, 'save preserves the attacker');
      click(0);
      resolveEventChoice(0);
      assert([G.cities[city.id].pop, G.cities[city.id].morale, G.cities[city.id].siegeDecay,
        G._eventCooldown.flood_siege], [9000, 25, 0.4, 24], 'restored flood settles exactly once');
    }

    for (const disband of [false, true]) {
      init();
      isolate('gen_overpowered');
      const actor = G.generals.wei.find(g => g.role !== 'ruler' && g.war + g.com > 170
        && !getGenMeta(g.name).values.includes('忠义'));
      const army = createUnit({ fac: 'wei', spawnCityId: 'ye',
        squads: [{ genName: actor.name, type: 'light', troops: 250, maxTroops: 250, morale: 50 }] });
      G.units = [army];
      G.turn = 20;
      G.genJoinTurn[actor.name] = 1;
      rollEventsV2();
      assert(G._pendingEvent?.ctx.genName, actor.name, 'veteran triggers a real petition');
      if (disband) {
        for (const squad of army.squads) squad.troops = 0;
        const save = _serializeG();
        click(3);
        assert([G._pendingEvent, G._poachVulnerable?.[actor.name], G._eventCooldown.gen_overpowered],
          [null, undefined, undefined], 'a depleted army invalidates its active event without resolving it');
        _deserializeG(save);
        assert(G._pendingEvent, null, 'load drops the depleted army event');
      } else {
        _deserializeG(_serializeG());
        assert(G._pendingEvent?.ctx.unit === G.units[0], true, 'load rebinds a live commander unit');
        click(3);
        assert(G._poachVulnerable[actor.name].threshold, getGenMeta(actor.name).values.includes('投机') ? 75 : 65,
          'the ignored commander receives the threshold for their values');
      }
    }

    {
      init();
      isolate('gen_overpowered');
      const actor = G.generals.wei.find(g => g.role !== 'ruler' && g.war + g.com > 170
        && !getGenMeta(g.name).values.includes('忠义'));
      const army = createUnit({ fac: 'wei', spawnCityId: 'ye',
        squads: [{ genName: actor.name, type: 'light', troops: 250, maxTroops: 250, morale: 50 }] });
      G.units = [army];
      G.turn = 20;
      G.genJoinTurn[actor.name] = 1;
      G.genLoyalty[actor.name] = G.loyaltyAccum[actor.name] = 60;
      rollEventsV2();
      const legacy = JSON.parse(_serializeG());
      assert(legacy._pendingEvent?.ctx.genName, actor.name, 'veteran is the saved event subject');
      delete legacy._pendingEvent.ctx.unit;
      _deserializeG(JSON.stringify(legacy));
      click(1);
      assert([G.genLoyalty[actor.name], G.loyaltyAccum[actor.name], G.units[0].squads[0].morale],
        [55, 55, 50], 'a legacy recall without a referenced unit settles just the named officer');
    }

    {
      init();
      const city = G.cities.ye;
      const officer = G.generals.wei.find(g => g.role !== 'ruler');
      const army = createUnit({ fac: 'wei', spawnCityId: city.id,
        squads: [{ genName: officer.name, type: 'light', troops: 250, maxTroops: 250, morale: 50 }] });
      G.units = [army];
      army.status = 'garrison';
      for (const place of Object.values(G.cities)) place.morale = 70;
      const commander = CITY_MAP[city.id];
      G.cities.legacy = { ...city, id: 'legacy' };
      Object.assign(city, { morale: 10, garrison: 0, majorRebellionCooldown: 0 });
      delete CITY_MAP[city.id];
      try {
        checkRebellions();
        assert([city.fac, army.status, getUnitTroops(army)], ['rebel', 'halt', 250],
          'an unmapped rebellion source falls back to halt while an unmapped refuge is ignored');
      } finally {
        CITY_MAP[city.id] = commander;
      }
    }

    for (const amount of [199, 200]) {
      init();
      isolate('reckless_trouble');
      const city = G.cities.ye;
      const officer = G.generals.wei.find(g => g.role !== 'ruler' && GEN_TAGS[g.name]?.temperament === 'reckless');
      G.units = [];
      for (const place of Object.values(G.cities)) place.prefect = null;
      Object.assign(city, { prefect: officer.name, morale: 50, gentry: 50 });
      city.counties.forEach(county => { county.loyalty = 50; });
      G.genLoyalty[officer.name] = G.loyaltyAccum[officer.name] = 60;
      G.factions.wei.res.gold = amount;
      rollEventsV2();
      assert(G._pendingEvent?.ctx.cityId, city.id, 'reckless prefect triggers an event in the city');
      resolveEventChoice(0);
      if (amount === 199) {
        assert([G._pendingEvent?.def.id, city.morale, G.factions.wei.res.gold],
          ['reckless_trouble', 50, 199], 'unaffordable compensation leaves the event open without mutation');
        click(1);
      }
      resolveEventChoice(0);
      assert([city.morale, city.gentry, G.factions.wei.res.gold, G.genLoyalty[officer.name],
        G.loyaltyAccum[officer.name], G._eventCooldown.reckless_trouble],
      amount === 200 ? [53, 50, 0, 55, 55, 18] : [47, 45, 199, 65, 65, 18],
      'only the chosen branch charges money and changes loyalty and morale once');
    }

    {
      init();
      isolate('scholar_visit');
      const city = G.cities.ye;
      for (const place of Object.values(G.cities)) if (place.fac === 'wei') place.fac = 'shu';
      G.cities.legacy = { ...city, id: 'legacy', fac: 'wei' };
      rollEventsV2();
      assert(G._pendingEvent, null, 'a historical or modded city with no map tile cannot host the scholar');
      const before = G.units.length;
      Object.assign(G.cities.legacy, { morale: 30, garrison: 0, minorRebellionCooldown: 0 });
      checkRebellions();
      assert(G.units.length, before, 'a revolt without a map tile cannot spawn a unit');
      city.fac = 'wei';
      delete G.cities.legacy;
      rollEventsV2();
      assert(G._pendingEvent?.ctx.city.id, city.id, 'a mapped city remains eligible');
      click(1);
    }

    for (const choice of [0, 1]) {
      init('wu');
      isolate('gentry_pressure');
      const names = ['陆逊', '顾雍', '全琮', '朱桓', '骆统'];
      const roster = G.generals.wu;
      G.generals.wu = roster.filter(g => g.role === 'ruler' || names.includes(g.name));
      G.genPost = {};
      G.units = [];
      for (const city of Object.values(G.cities)) if (city.fac === 'wu') city.prefect = null;
      G.turn = 7;
      rollEventsV2();
      const petitioners = G._pendingEvent?.ctx.noOfficeGens;
      assert(petitioners?.length, 3, 'the strongest eligible family rolls a petition');
      const slots = getPostSlots('wu');
      const posts = [...MIL_POSTS.tier3.slice(0, slots.mil[0]), ...CIV_POSTS.tier3.slice(0, slots.civ[0])];
      const incumbents = roster.filter(g => g.role !== 'ruler' && !names.includes(g.name)).slice(0, posts.length);
      for (const [index, officer] of incumbents.entries()) {
        G.generals.wu.push(officer);
        assert(appointGenPost(officer.name, posts[index].name, 'wu'), true, 'fill a pending office');
      }
      assert(getFacPosts('wu').length, posts.length, 'all civil and military slots are filled');
      for (const name of petitioners) G.genLoyalty[name] = G.loyaltyAccum[name] = 60;
      if (choice === 1) delete G.genLoyalty[petitioners[1]];
      _deserializeG(_serializeG());
      click(choice);
      resolveEventChoice(choice);
      const pledged = choice === 0 ? petitioners : petitioners.slice(0, 1);
      assert(G._eventPromises.map(p => [p.genName, p.deadline, p.penalty]),
        pledged.map(name => [name, 10, choice === 0 ? -8 : -5]),
        'a full court records one promise per selected petitioner even after loading and retrying');
      assert(petitioners.map(name => G.genLoyalty[name]),
        choice === 0 ? [70, 70, 70] : [68, undefined, 55], 'only existing loyalty is adjusted');
      G.turn = 11;
      checkEventPromises();
      checkEventPromises();
      assert([G._eventPromises.length, G.genLoyalty[petitioners[0]], G.loyaltyAccum[petitioners[0]]],
        [0, choice === 0 ? 62 : 63, choice === 0 ? 62 : 63], 'late office promise penalizes each petitioner once');
    }

    {
      init();
      isolate('harvest_bounty');
      const city = G.cities.ye;
      for (const place of Object.values(G.cities)) if (place.fac === 'wei') place.fac = 'shu';
      const legacy = { ...city, id: 'legacy', fac: 'wei', storage: 25000, _grainBonus: 0 };
      G.cities.legacy = legacy;
      G.seasonIdx = SEASONS.indexOf('秋');
      rollEventsV2();
      assert(G._pendingEvent?.ctx.city.id, legacy.id, 'rich unmapped city qualifies for harvest');
      const army = G.units.find(unit => unit.fac === 'wei');
      const morale = army.squads[0].morale;
      assert(def('harvest_bounty').choices(G._pendingEvent.ctx)[0].desc.includes('辖区内无部队'), true,
        'a city without a location offers no area morale bonus');
      click(0);
      assert([legacy.storage, legacy._grainBonus, army.squads[0].morale], [21250, 0.15, morale],
        'harvest applies economic effects without touching an unrelated army');
    }
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
