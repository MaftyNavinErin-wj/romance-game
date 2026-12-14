'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r38-event-personnel-loyalty', launch, () => {
    const { assert, click, init, isolate } = eventAudit;

    for (const missing of [false, true]) {
      init();
      isolate('gen_restless');
      G.turn = 20;
      const general = G.generals.wei.find(g => g.role !== 'ruler' &&
        (getGenMeta(g.name).values?.includes('野心') || GEN_TAGS[g.name]?.combat === 'hawk'));
      const { name } = general;
      G.generals.wei = G.generals.wei.filter(g => g.role === 'ruler' || g === general);
      G.units = [];
      delete G.genPost[name];
      for (const city of Object.values(G.cities)) if (city.prefect === name) city.prefect = null;
      G.genJoinTurn[name] = 14;
      G.genLoyalty[name] = G.loyaltyAccum[name] = 65;
      rollEventsV2();
      assert(G._pendingEvent, null, 'loyalty 65 bars the idle officer from asking to deploy');
      G.genLoyalty[name] = 64;
      rollEventsV2();
      assert(G._pendingEvent?.ctx.genName, name, 'loyalty 64 permits the request at six turns of service');
      if (missing) delete G.genLoyalty[name];
      const after = missing ? undefined : 64 - (getGenMeta(name).values?.includes('投机') ? 10 : 5);
      click(2);
      assert([G.genLoyalty[name], G.loyaltyAccum[name], G._eventPromises.length, G._eventCooldown.gen_restless],
        [after, after, 0, 24], 'reassurance modifies existing loyalty without setting a deployment promise');
    }

    for (const withOffice of [false, true]) {
      init();
      isolate('gen_overpowered');
      G.turn = 20;
      const general = G.generals.wei.find(g => g.role !== 'ruler' && g.war + g.com > 170 &&
        !getGenMeta(g.name).values?.includes('忠义'));
      const { name } = general;
      for (const city of Object.values(G.cities)) if (city.prefect === name) city.prefect = null;
      delete G.genPost[name];
      if (withOffice) G.cities.ye.prefect = name;
      G.genJoinTurn[name] = 8;
      G.units = [createUnit({ fac: 'wei', spawnCityId: 'ye',
        squads: [{ genName: name, type: 'light', troops: 250, maxTroops: 250, morale: 35 }] })];
      G.factions.wei.res.gold = 300;
      delete G.genLoyalty[name];
      rollEventsV2();
      assert(G._pendingEvent?.ctx.genName, name, 'command tenure qualifies with fallback loyalty');
      click(0);
      assert([G.factions.wei.res.gold, G.genLoyalty[name], G.loyaltyAccum[name], G._eventPromises.length],
        [withOffice ? 0 : 300, undefined, undefined, withOffice ? 0 : 1],
        'appointment status selects cash or a timed promise even with no personal loyalty entry');
      if (!withOffice) assert(G._eventPromises[0], { genName: name, fid: 'wei', type: 'B3_office',
        promisedAt: 20, deadline: 23, penalty: -12 }, 'the promise retains the commander identity and deadline');
    }

    init('shu');
    isolate('warrior_rivalry');
    const pair = ['关羽', '赵云'];
    G.generals.shu = G.generals.shu.filter(g => g.role === 'ruler' || pair.includes(g.name));
    setIntimacy(...pair, 30);
    rollEventsV2();
    const { genA, genB } = G._pendingEvent.ctx;
    delete G.genLoyalty[genA];
    delete G.genLoyalty[genB];
    delete G.loyaltyAccum;
    click(1);
    assert([getIntimacy(...pair), G.genLoyalty[genA], G.genLoyalty[genB], G.loyaltyAccum,
      G._eventCooldown.warrior_rivalry],
    [35, undefined, undefined, undefined, 24], 'reprimand improves the pair relationship despite omitted ledgers');

    for (const option of [0, 1]) {
      init();
      isolate('reckless_trouble');
      const general = G.generals.wei.find(g => g.role !== 'ruler' && GEN_TAGS[g.name]?.temperament === 'reckless');
      const { name } = general;
      const city = G.cities.ye;
      for (const place of Object.values(G.cities)) place.prefect = null;
      city.morale = 99;
      city.gentry = 50;
      for (const county of city.counties) county.loyalty = 50;
      const { q, r } = CITY_MAP[city.id];
      const outside = hexNeighbors(q, r).find(n => !HEX_CITY[hkey(n.col, n.row)]);
      G.units = [createUnit({ fac: 'wei', spawnCityId: city.id, squads: [
        { genName: null, type: 'light', troops: 100, maxTroops: 100, morale: 60 },
        { genName: name, type: 'light', troops: 250, maxTroops: 250, morale: 60 },
      ] })];
      const [army] = G.units;
      assert(army.squads[0].genName, null, 'the army contains an unassigned squad');
      Object.assign(army, { status: 'garrison', hq: outside.col, hr: outside.row });
      rollEventsV2();
      assert(G._pendingEvent, null, 'reporting as garrison off the city tile cannot generate trouble');
      Object.assign(army, { hq: q, hr: r });
      G.factions.wei.res.gold = 200;
      rollEventsV2();
      assert([G._pendingEvent?.ctx.cityId, G._pendingEvent?.ctx.genName], [city.id, name],
        'the garrison city and assigned reckless officer identify the event');
      delete G.genLoyalty[name];
      delete G.loyaltyAccum;
      click(option);
      assert([G.factions.wei.res.gold, city.morale, city.gentry, G.genLoyalty[name], G.loyaltyAccum,
        G._eventCooldown.reckless_trouble],
      option === 0 ? [0, 100, 50, undefined, undefined, 18] : [200, 96, 45, undefined, undefined, 18],
      'both rulings settle city and treasury effects with missing loyalty');
    }

    for (const option of [0, 1]) {
      init();
      isolate('propaganda_war');
      for (const relation of Object.values(G.diplo)) relation.status = 'neutral';
      rollEventsV2();
      assert(G._pendingEvent, null, 'a proclamation requires an enemy');
      G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
      G.reputation.wei = 60;
      const squad = G.units.find(u => u.fac === 'wei').squads[0];
      const morale = squad.morale;
      const hawk = G.generals.wei.find(g => GEN_TAGS[g.name]?.combat === 'hawk');
      G.genFactionMod[hawk.name] = 0;
      rollEventsV2();
      const { genName } = G._pendingEvent.ctx;
      delete G.genLoyalty[genName];
      Math.random = () => 0.99;
      click(option);
      assert([G.reputation.wei, G.genFactionMod[hawk.name], squad.morale,
        G.genLoyalty[genName], G.loyaltyAccum[genName], G._eventCooldown.propaganda_war],
      [option === 0 ? 58 : 60, option === 0 ? -2 : 0, morale, undefined, undefined, 18],
      'a failed proclamation and refusing to publish differ in reputation and hawk support');
    }
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
