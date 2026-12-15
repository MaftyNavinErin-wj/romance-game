'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r65-gentry', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const home = CITY_TO_STATE.chengdu;
      const capitalState = CITY_TO_STATE.ye;
      const shuHome = _isFacHomeRegion('shu', home);
      delete CITY_TO_STATE.chengdu;
      const missingCapitalState = _isFacHomeRegion('shu', home);
      CITY_TO_STATE.chengdu = home;
      const missingRegionalFaction = _isFacHomeRegion('wei', 'absent-local-state');
      const weiHome = _isFacHomeRegion('wei', capitalState);

      // A partial old save keeps existing county records and recovers a city's omitted table next tick.
      const saved = JSON.parse(_serializeG());
      const cityId = 'yiling';
      delete saved.cities[cityId].counties;
      Object.assign(saved.cities[cityId], { gentry: 69, prefect: null, occupied: 0 });
      _deserializeG(JSON.stringify(saved));
      const city = G.cities[cityId];
      const missingCounty = city.counties === undefined;
      G.units = [];
      processGentry();
      const recovered = city.counties.map(c => [c.name, c.loyalty]);
      const templateNames = COUNTY_DATA[cityId].map(c => c.name);
      const normalized = city.counties.reduce((sum, c) => sum + c.popShare, 0);

      const place = Object.values(G.cities).find(c => c.counties?.some(isMagnateCounty));
      const magnate = place.counties.find(isMagnateCounty);
      const nonMagnate = place.counties.find(c => !isMagnateCounty(c));
      const stock = counts => {
        const fixture = { ...place, counties: counts, gentry: 60 };
        return [getGentryGoldMult(fixture), getCityProd(fixture).gold];
      };
      const mixed = [{ ...magnate, loyalty: 80, popShare: 0.25 }, { ...nonMagnate, loyalty: 10, popShare: 0.75 }];
      const earnings = [stock(mixed), stock(mixed.map(c => ({ ...c, popShare: 0 }))), stock(undefined)];

      const preserve = city.counties;
      const dry = 'r65-inactive-owner';
      G.facIdentity[dry] = { stage: 'warlord' };
      G.cities.r65county = { fac: dry, counties: [{ loyalty: 100, popShare: 1 }, { loyalty: null, popShare: 0 }] };
      G.cities.r65legacy = { fac: dry, gentry: 0 };
      G.cities.r65unknown = { fac: dry };
      const uncheckedSiege = { fac: 'rebel', status: 'siege', siegeTarget: 'r65legacy', squads: [] };
      G.units = [uncheckedSiege];
      processGentry();
      const missingSiege = [G.cities.r65legacy.fac, uncheckedSiege.status];
      const bounds = [G.cities.r65county.gentry, G.cities.r65county.counties[1].loyalty,
        G.cities.r65legacy.gentry, G.cities.r65unknown.gentry === undefined, city.counties === preserve];
      delete G.cities.r65county;
      delete G.cities.r65legacy;
      delete G.cities.r65unknown;

      // Follow actual tick-based surrender with mixed county support and simultaneous besiegers.
      const oldFac = city.fac;
      const winner = 'wei';
      G.turn = 30;
      for (const [a, b] of [[winner, oldFac], [oldFac, winner]]) {
        G.diplo[a + '-' + b] = { ...G.diplo[a + '-' + b], status: 'enemy', _warDeclaredTurn: 0 };
      }
      if (!isHostile(winner, oldFac)) throw Error('Expected Shu and Wei to be at war');
      const troops = (count, morale) => [{ genName: null, troops: count, maxTroops: count, morale, type: 'heavy' }];
      const neighbor = { q: CITY_MAP[cityId].q + 1, r: CITY_MAP[cityId].r };
      const besieger = (id, fac) => ({
        id, fac, status: 'siege', siegeTarget: cityId, _siegeTurnCount: 2, hq: neighbor.q, hr: neighbor.r,
        squads: troops(1000, 75), hexPath: [], movePath: [],
      });
      const entrant = besieger('r65-entrant', winner);
      const rival = besieger('r65-rival', 'wu');
      const defender = { ...besieger('r65-defender', oldFac), status: 'garrison', hq: CITY_MAP[cityId].q,
        hr: CITY_MAP[cityId].r, squads: troops(100, 80) };
      delete defender.siegeTarget;
      const veteran = { ...defender, id: 'r65-veteran', squads: troops(400, 80), hexPath: [[1, 1]] };
      G.units = [entrant, rival, defender, veteran];
      const setCounties = weakShare => {
        city.counties = [
          { name: 'Garrison seat', type: 'seat', popShare: 1 - weakShare, loyalty: 65, _initPop: 1e9 },
          { name: 'Local clan', type: 'clan_base', popShare: weakShare, loyalty: 10, _initPop: 1e9 },
        ];
      };
      setCounties(0.19);
      processGentry();
      const belowShare = [city.fac, entrant.status];
      setCounties(0.2);
      Object.assign(city, { morale: 50, pop: 100000, garrison: 4000 });
      delete G._cityChangeLog;
      const weiGold = G.factions[winner].res.gold;
      const retreat = _doRetreat2Hex;
      _doRetreat2Hex = undefined;
      try {
        processGentry();
      } finally {
        _doRetreat2Hex = retreat;
      }
      const takeover = {
        city: [city.fac, city.occupied, city.garrison, city.morale, city.pop, city.gentry],
        counties: city.counties.map(c => [c.loyalty, c._initPop]),
        journal: G._cityChangeLog,
        entrant: [entrant.status, getUnitNodeId(entrant), entrant.siegeTarget === undefined, entrant._apRemaining],
        rival: [rival.status, rival.hq, rival.hr, rival.siegeTarget === undefined],
        rivalLocation: [neighbor.q, neighbor.r],
        defender: defender.squads[0].troops,
        veteran: [veteran.squads[0].troops, veteran.squads[0].morale, veteran.status, veteran.hexPath],
        gold: G.factions[winner].res.gold - weiGold,
      };

      // A lost-city unrest promise clears, while a still-owned city riots only after its due turn.
      const unrest = G.cities.luocheng;
      Object.assign(unrest, { gentry: 0, morale: 60, garrison: 500, pop: 100000 });
      unrest.counties.forEach(c => { c.loyalty = 0; });
      const officer = G.generals.shu.find(g => g.role !== 'ruler').name;
      delete G.genPost[officer];
      for (const place of Object.values(G.cities)) if (place.prefect === officer) place.prefect = null;
      G.genLoyalty[officer] = 60;
      G._eventPromises = [
        { fid: 'shu', type: 'C4_unrest', deadline: 30, _c4data: { cityId } },
        { fid: 'shu', type: 'C4_unrest', deadline: 30, _c4data: { cityId: unrest.id } },
        { fid: 'shu', type: 'G7_office', deadline: 30, genName: officer, penalty: -5 },
      ];
      _fastForward = true;
      checkEventPromises();
      const onDeadline = [G._eventPromises.length, G.genLoyalty[officer], unrest.morale, unrest.pop, unrest.garrison];
      G.turn = 31;
      checkEventPromises();
      const expired = [G._eventPromises.length, G.genLoyalty[officer], unrest.morale, unrest.pop,
        unrest.garrison, unrest.gentry, unrest.counties.every(c => c.loyalty === 0)];
      checkEventPromises();
      const repeated = [G.genLoyalty[officer], unrest.morale, unrest.pop];
      _fastForward = false;
      return { home: [shuHome, missingCapitalState, missingRegionalFaction, weiHome], missingCounty,
        recovered, templateNames, normalized, earnings, bounds, missingSiege, belowShare, takeover, onDeadline,
        expired, repeated };
    });
    assert.deepEqual(result.home, [true, false, false, true]);
    assert.equal(result.missingCounty, true);
    assert.deepEqual(result.recovered.map(([name]) => name), result.templateNames);
    assert.ok(result.recovered.every(([, loyalty]) => loyalty > 67 && loyalty <= 71));
    assert.ok(Math.abs(result.normalized - 1) < 0.001);
    const [weighted, weightless, legacy] = result.earnings;
    assert.ok(Math.abs(weighted[0] - 0.99375) < 1e-9);
    assert.deepEqual([weightless[0], legacy[0]], [1, 1.05]);
    assert.ok(weighted[1] <= weightless[1] && weightless[1] < legacy[1]);
    assert.deepEqual(result.bounds, [70, null, 25, true, true]);
    assert.deepEqual(result.missingSiege, ['r65-inactive-owner', 'siege']);
    assert.deepEqual(result.belowShare, ['shu', 'siege']);
    assert.deepEqual(result.takeover.city, ['wei', 12, 0, 60, 100000, 40]);
    assert.deepEqual(result.takeover.counties, [[45, 80000], [20, 20000]]);
    assert.deepEqual(result.takeover.journal, [{ turn: 30, cityId: 'yiling', from: 'shu', to: 'wei' }]);
    assert.deepEqual(result.takeover.entrant, ['garrison', 'yiling', true, 0]);
    assert.deepEqual(result.takeover.rival, ['halt', ...result.takeover.rivalLocation, true]);
    assert.deepEqual([result.takeover.defender, result.takeover.gold], [0, 0]);
    assert.deepEqual(result.takeover.veteran, [280, 20, 'halt', []]);
    assert.deepEqual(result.onDeadline, [2, 60, 60, 100000, 500]);
    assert.deepEqual(result.expired, [0, 55, 35, 95000, 0, 0, true]);
    assert.deepEqual(result.repeated, [55, 35, 95000]);
    consoleCollector?.assertClean();
    console.log('PASS gentry regional fallbacks, partial county save, county surrender, pacification and promise expiry');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
