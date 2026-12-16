'use strict';
const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

const run = battleCase('r142-economy', async page => {
  await page.evaluate(() => {
    const check = (pass, label) => { if (!pass) throw Error(label); };
    const reset = () => {
      G.playerFac = G.selFac = 'shu';
      initGame('214');
      G.playerFac = G.selFac = 'shu';
      G.turn = 40;
      G.logs = [];
      G.units = [];
    };
    const pair = (a, b, state) => {
      G.diplo[a + '-' + b] = { ...state };
      G.diplo[b + '-' + a] = { ...state };
    };

    // AI evacuation checks the static definition even for an owned, saved neighbor.
    reset();
    const source = G.cities.chengdu;
    const definition = CITY_MAP[source.id];
    const roads = ROAD_ADJ[source.id];
    const stale = 'r142-stale';
    G.playerFac=G.selFac='wei';
    G._migratedThisTurn=false;
    G.cities[stale] = { ...source, id: stale, pop: 90000 };
    ROAD_ADJ[source.id] = [stale];
    try {
      G.factions.shu.ethos = null;
      source.pop = 200000;
      source.garrison = 0;
      source._migrateCooldown = 0;
      pair('shu', 'wei', { status: 'enemy', rel: 0 });
      const pos = Array.from({ length: 13 }, (_, i) => definition.q + i - 6)
        .find(q => hexDist(q, definition.r, definition.q, definition.r) === 3);
      check(Number.isInteger(pos), 'hostile army distance');
      G.units = [{ fac: 'wei', hq: pos, hr: definition.r, squads: [{ troops: 4000 }] }];
      _aiConsiderMigration('shu');
      check(source.pop === 200000 && G.cities[stale].pop === 90000,
        'stale destination does not receive evacuees');
    } finally {
      ROAD_ADJ[source.id] = roads;
      delete G.cities[stale];
    }

    // A faction can lose its last city and still hold a field army.
    reset();
    const wuCities = Object.values(G.cities).filter(c => c.fac === 'wu');
    wuCities.forEach(c => { c.fac = 'wei'; });
    G.units = [battleFixture.army('wu', G.generals.wu[0].name, 1000)];
    setFactionIdentity('wu', 'stage', 'regional');
    G.diplo = {};
    G._tradeAgreements = [];
    pair('shu', 'wu', { status: 'vassal', suzerain: 'wu', rel: 60 });
    const foodRate = getTributeRates('wu').food;
    check(foodRate > 0, 'landless suzerain tribute rate');
    const shuFood = () => Object.values(G.cities)
      .filter(c => c.fac === 'shu').reduce((total, c) => total + c.storage, 0);
    const totalFood = () => Object.values(G.cities).reduce((total, c) => total + c.storage, 0);
    const foodBefore = shuFood();
    const worldFoodBefore = totalFood();
    const grainDue = Math.floor(foodBefore * foodRate);
    G.genPost = {};
    G.factions.shu.res.gold = 100000;
    const goldBefore = G.factions.wu.res.gold;
    processFacEconomy();
    check(grainDue > 0 && shuFood() === foodBefore - grainDue && totalFood() === worldFoodBefore - grainDue,
      'landless suzerain: tributary grain deduction ' + JSON.stringify([foodBefore, shuFood(), foodRate, getTributeRates('wu').food, getSuzerain('shu')]));
    check(G.factions.wu.res.gold > goldBefore && G.diplo['shu-wu'].rel > 60,
      'landless suzerain: gold and relationship settlement ' + JSON.stringify([goldBefore, G.factions.wu.res.gold, G.factions.shu._tributePaid, G.diplo['shu-wu'].rel]));

    reset();
    const city = Object.values(G.cities).find(c => c.fac === 'shu' && CITY_TO_STATE[c.id]);
    const state = CITY_TO_STATE[city.id];
    const nominee = G.generals.shu.find(g => g.role !== 'ruler');
    G.generals.shu = [nominee];
    nominee.pol = 85;
    city.prefect = null;
    Object.values(G.cities).filter(c => c.fac === 'shu' && c !== city)
      .forEach(c => { c.fac = 'wei'; });
    delete CITY_TO_STATE[city.id];
    try {
      aiDoAppointments('shu');
      check(city.prefect === nominee.name, 'unmapped city can appoint prefect');
    } finally {
      CITY_TO_STATE[city.id] = state;
    }

    // The rule scheduler excludes off-scenario factions. Exercise the shared resolver
    // directly with a stale relation to verify the event guard alongside settlement.
    reset();
    check(!getScenarioFactions().includes('rebel'), 'off-scenario diplomacy fixture');
    G.diplo = {};
    pair('rebel', 'shu', { status: 'neutral', rel: 5, _brokenAllyTurn: 34 });
    G.factions.rebel.res.gold = 5000000;
    G.reputation.rebel = 90;
    setFactionIdentity('rebel', 'type', 'warlord');
    setFactionIdentity('shu', 'type', 'han_royal');
    const originalTrigger = triggerFactionEvent;
    const events = [];
    triggerFactionEvent = (...args) => { events.push(args); return originalTrigger(...args); };
    try {
      battleFixture.roll(0);
      aiDoDiplo('rebel');
      check(G.diplo['rebel-shu'].status === 'enemy' && G.diplo['shu-rebel']._betrayal === true,
        'off-scenario AI declares war and records betrayal');
      check(G.reputation.rebel < 90 && G._diploCD_rebel_shu === 15,
        'off-scenario AI reputation and cooldown');
      check(!events.some(([event, fid]) => fid === 'rebel' && ['betray', 'warDeclare'].includes(event)),
        'off-scenario AI skips scenario faction events');
    } finally {
      triggerFactionEvent = originalTrigger;
    }
  });
});

module.exports = { run };
