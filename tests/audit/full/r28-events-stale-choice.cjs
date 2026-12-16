'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r28-events-stale-choice', launch, async () => {
    const { assert, click, def, init, isolate, show } = eventAudit;

    function prepareRecklessPrefect() {
      init();
      isolate('reckless_trouble');
      for (const fid of getScenarioFactions()) G.factions[fid]._eliminated = false;
      const city = G.cities.ye;
      const prefect = G.generals.wei.find(g => g.role !== 'ruler' && GEN_TAGS[g.name]?.temperament === 'reckless');
      assert(Boolean(prefect), true, 'real reckless prefect');
      for (const c of Object.values(G.cities)) Object.assign(c, { morale: 75, prefect: null });
      for (const county of city.counties) county.loyalty = 50;
      Object.assign(city, { morale: 0, gentry: 50, prefect: prefect.name, garrison: 0, majorRebellionCooldown: 0 });
      G.genLoyalty[prefect.name] = G.loyaltyAccum[prefect.name] = 60;
      G.units = [];
      return { city, name: prefect.name };
    }

    let { city, name } = prepareRecklessPrefect();
    await nextTurn();
    assert([G.turn, city.fac, city.gentry, G._pendingEvent, G._eventCooldown.reckless_trouble],
      [2, 'rebel', 50, null, undefined], 'natural revolt discards the event with no cooldown or county effects');
    Math.random = () => 0.99;
    await nextTurn();
    assert(G.turn, 3, 'invalid event cannot block another turn');

    ({ city, name } = prepareRecklessPrefect());
    rollEventsV2();
    assert(G._pendingEvent?.ctx.cityId, city.id, 'original event is offered');
    const stale = G._pendingEvent;
    city.fac = 'rebel';
    Object.assign(city, { morale: 30, gentry: 50 });
    const riot = _makeRiotNotice('wei', city);
    G._eventQueue = [stale, riot];
    const saved = _serializeG();
    const gold = G.factions.wei.res.gold;
    click(1);
    await new Promise(resolve => setTimeout(resolve, 180));
    assert([G._pendingEvent?.def.id, G._eventQueue.length], ['_c4_riot', 0], 'stale active and queued choices yield to notice');
    assert([city.morale, city.gentry, G.genLoyalty[name], G.factions.wei.res.gold, G._eventCooldown.reckless_trouble],
      [30, 50, 60, gold, undefined], 'stale click charges nothing and changes neither city nor general');
    click(0);
    _deserializeG(saved);
    assert([G._pendingEvent?.def.id, G._eventQueue.length, G.cities.ye.fac], ['_c4_riot', 0, 'rebel'], 'restore drops stale events but keeps alert');
    click(0);

    init();
    const army = G.units.find(u => u.fac === 'wei');
    const enemy = G.cities.xiangyang;
    const flood = def('flood_siege');
    Object.assign(army, { status: 'siege', siegeTarget: enemy.id });
    Object.assign(enemy, { fac: 'shu', pop: 10000, morale: 40, siegeDecay: 0 });
    const ctx = { cityId: enemy.id, unitId: army.id, hist: true, fid: 'wei' };
    const legacy = { def: flood, ctx };
    _showEventToPlayer(legacy);
    const siegeSave = _serializeG();
    _deserializeG(siegeSave);
    assert([G._pendingEvent?.def.id, G.cities[enemy.id].fac], ['flood_siege', 'shu'], 'restored siege can target an enemy city with legacy actor format');
    click(0);
    const affected = G.cities[enemy.id];
    assert([affected.pop, affected.morale, affected.siegeDecay], [9000, 25, 0.4], 'enemy siege option still applies');
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
