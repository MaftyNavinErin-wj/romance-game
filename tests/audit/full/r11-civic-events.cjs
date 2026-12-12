'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r11-civic-events', context => context.route('https://fonts.googleapis.com/**', route =>
    route.fulfill({ contentType: 'text/css', body: '' })));
  try {
    const result = await page.evaluate(() => {
      startAs('wei', '214');
      G.units = [];
      const city = G.cities.ye;
      for (const c of Object.values(G.cities)) if (c !== city && c.fac === 'wei') c.fac = 'wu';
      const modal = document.getElementById('eventModal');
      const balance = c => [c.pop, c.morale, c.popQuality, c._plague?.hopsLeft ?? null];
      const healthy = (c, clinic = 0) => {
        Object.assign(c, { pop: 10000, morale: 50, popQuality: 60, buildings: { clinic } });
        delete c._plague;
      };
      const counties = () => city.counties.map(c => c.loyalty);
      const plague = [];
      const def = EVENT_DEFS.find(event => event.id === 'plague');
      for (const [gold, option, clinic] of [[300, 0, 0], [150, 1, 0], [0, 2, 0], [0, 2, 1]]) {
        healthy(city, clinic);
        city.counties.forEach(county => { county.loyalty = 50; });
        city.gentry = 50;
        G.factions.wei.res.gold = gold;
        for (const [id, fac] of Object.entries(G.factions)) fac._eliminated = id !== 'wei';
        G._eventCooldown = Object.fromEntries(EVENT_DEFS.filter(event => event !== def).map(event => [event.id, 100]));
        G._eventCatCooldown = {};
        G.seasonIdx = SEASONS.indexOf('夏');
        Math.random = () => 0.05;
        rollEventsV2();
        const missed = !G._pendingEvent;
        Math.random = () => 0;
        rollEventsV2();
        Math.random = () => 0.5;
        const options = [...modal.querySelectorAll('[onclick^="resolveEventChoice("]')];
        const blocked = options.map(el => el.style.pointerEvents === 'none');
        const clinicNote = modal.textContent.includes('幸有医馆');
        options[option].click();
        plague.push([missed, blocked, clinicNote, balance(city), G.factions.wei.res.gold,
          city.gentry, counties().every(loyalty => loyalty === city.gentry), G._eventCooldown.plague]);
      }

      const outbreak = G.cities.ye;
      ensureCityNeighbors();
      const [targetId, rebelId] = G._cityNeighbors[outbreak.id];
      const target = G.cities[targetId];
      const rebel = G.cities[rebelId];
      const spread = [];
      for (const [sourceOwner, targetOwner, gold, clinic, draw] of [
        ['rebel', 'wei', 300, 0, 0], ['wei', 'wei', 300, 1, 0.30], ['wei', 'wei', 300, 1, 0],
        ['wei', 'shu', 300, 0, 0], ['wei', 'shu', 150, 1, 0], ['wei', 'shu', 149, 0, 0],
      ]) {
        healthy(outbreak);
        healthy(target, clinic);
        healthy(rebel);
        outbreak.fac = sourceOwner;
        rebel.fac = 'rebel';
        target.fac = targetOwner;
        G._cityNeighbors[outbreak.id] = [rebel.id, target.id, 'missing'];
        G._cityNeighbors[target.id] = [outbreak.id];
        outbreak._plague = { turn: G.turn, hopsLeft: 2 };
        target.counties.forEach(county => { county.loyalty = 50; });
        target.gentry = 50;
        G.factions[targetOwner].res.gold = gold;
        getAiPersonality('shu').diploAggro = 0.4;
        Math.random = () => draw;
        processPlagueSpreads();
        const first = [balance(outbreak), balance(target), balance(rebel), target.gentry, G.factions[targetOwner].res.gold];
        if (sourceOwner === 'wei' && draw === 0) {
          G._cityNeighbors[target.id] = [outbreak.id];
          processPlagueSpreads();
        }
        spread.push([first, balance(outbreak), balance(target)]);
        delete target._plague;
        delete outbreak._plague;
      }

      city.fac = 'wei';
      const sourceCounties = [
        { type: 'seat', popShare: 0.2, loyalty: 30, clanFamily: 'family' },
        { type: 'clan_base', popShare: 0.3, loyalty: 95, clanFamily: ['other', null, 'family'] },
        { type: 'clan_base', popShare: 0.2, loyalty: 2, clanFamily: 'family' },
        { type: 'clan_base', popShare: 0.1, loyalty: 80, clanFamily: 'stranger' },
        { type: 'rural', popShare: 0.2, loyalty: 50 },
      ];
      city.counties = sourceCounties;
      city.gentry = 52.9;
      applyFamilyLoyaltyShock('wu', 'family', 8);
      applyFamilyLoyaltyShock('wei', null, 8);
      const ignored = [counties(), city.gentry];
      applyFamilyLoyaltyShock('wei', 'family', 8);
      const raised = [counties(), city.gentry];
      applyFamilyLoyaltyShock('wei', 'family', -12);
      const lowered = [counties(), city.gentry];

      for (const c of Object.values(G.cities)) c.morale = 50;
      Object.assign(city, { fac: 'wei', prefect: null, pop: 100000, garrison: 0, morale: 40,
        minorRebellionCooldown: 0, majorRebellionCooldown: 0 });
      Math.random = () => 0;
      checkRebellions();
      const threshold = [city.fac, city.morale, G.units.length];
      city.morale = 39;
      Math.random = () => 0.008;
      checkRebellions();
      const equalOdds = [city.morale, G.units.length];
      Math.random = () => 0;
      checkRebellions();
      const unit = G.units.at(-1);
      const minor = [city.fac, city.morale, city.minorRebellionCooldown, unit.fac, unit.rebelOrigin, getUnitTroops(unit)];
      checkRebellions();
      const cooled = [city.minorRebellionCooldown, G.units.length];
      const officer = G.generals.wei.find(gen => gen.role !== 'ruler').name;
      G.loyaltyAccum[officer] = 70;
      Object.assign(city, { morale: 19, prefect: officer, billetPool: [{ troops: 100 }] });
      checkRebellions();
      const major = [city.fac, city.morale, city.garrison, city.prefect, city.billetPool, city.majorRebellionCooldown,
        city.minorRebellionCooldown, G.loyaltyAccum[officer], G._cityChangeLog.at(-1),
        city._supplyRestoreTurns === SUPPLY_CITY_RESTORE_TURNS];
      return { plague, spread, ignored, raised, lowered, threshold, equalOdds, minor, cooled, major, turn: G.turn };
    });
    assert.deepEqual(result.plague, [
      [true, [false, false, false], false, [9600, 45, 55, null], 0, 53, true, 12],
      [true, [true, false, false], false, [9400, 40, 50, null], 0, 50, true, 12],
      [true, [true, true, false], false, [9200, 35, 45, 2], 0, 50, true, 12],
      [true, [true, true, false], true, [9600, 35, 45, 2], 0, 50, true, 12],
    ]);
    const clear = [10000, 50, 60, null];
    const frozen = [10000, 50, 60, 2];
    const noClinic = [9200, 35, 45, 1];
    const clinic = [9600, 35, 45, 1];
    assert.deepEqual(result.spread, [
      [[frozen, clear, clear, 50, 300], frozen, clear],
      [[clear, clear, clear, 50, 300], clear, clear],
      [[clear, clinic, clear, 50, 300], [9200, 35, 45, 0], [9600, 35, 45, null]],
      [[clear, noClinic, clear, 53, 0], [9200, 35, 45, 0], [9200, 35, 45, null]],
      [[clear, clinic, clear, 50, 0], [9200, 35, 45, 0], [9600, 35, 45, null]],
      [[clear, noClinic, clear, 50, 149], [9200, 35, 45, 0], [9200, 35, 45, null]],
    ]);
    assert.deepEqual(result.ignored, [[30, 95, 2, 80, 50], 52.9]);
    assert.deepEqual(result.raised, [[30, 100, 18, 80, 50], 57.6]);
    assert.deepEqual(result.lowered, [[30, 76, 0, 80, 50], 46.8]);
    assert.deepEqual(result.threshold, ['wei', 40, 0]);
    assert.deepEqual(result.equalOdds, [39, 0]);
    assert.deepEqual(result.minor, ['wei', 41, 3, 'rebel', 'ye', 400]);
    assert.deepEqual(result.cooled, [2, 1]);
    assert.deepEqual(result.major, ['rebel', 30, 0, null, [], 10, 1, 67,
      { turn: result.turn, cityId: 'ye', from: 'wei', to: 'rebel' }, true]);
    consoleCollector.assertClean();
    console.log('PASS plague choices and spread, county shocks, and rebellion thresholds and effects');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });

