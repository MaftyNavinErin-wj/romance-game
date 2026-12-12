'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r10-event-pool', context => context.route('https://fonts.googleapis.com/**', route =>
    route.fulfill({ contentType: 'text/css', body: '' })));
  try {
    const result = await page.evaluate(() => {
      startAs('wei', '214');
      const city = G.cities.ye;
      const faction = G.factions.wei;
      const modal = document.getElementById('eventModal');
      const initialize = (id, automatic = false) => {
        G._eventCooldown = Object.fromEntries(EVENT_DEFS.filter(def => def.id !== id).map(def => [def.id, 100]));
        G._eventCatCooldown = {};
        Math.random = () => 0;
        _fastForward = automatic;
        city.fac = 'wei';
        return EVENT_DEFS.find(def => def.id === id);
      };
      for (const c of Object.values(G.cities)) if (c !== city && c.fac === 'wei') c.fac = 'wu';
      G.units = [];
      const pending = () => G._pendingEvent?.def.id ?? null;
      const click = option => modal.querySelector(`[onclick="resolveEventChoice(${option})"]`).click();
      const status = def => [pending(), G._eventCooldown[def.id] ?? null, G._eventCatCooldown[def.category] ?? null];

      const scholar = [];
      for (const [gold, option, automatic, hasPrefect] of [
        [99, 0, false, true], [100, 0, false, true], [200, 1, true, false],
        [100, 0, true, true], [50, 2, true, false], [49, 2, true, false],
      ]) {
        const def = initialize('scholar_visit', automatic);
        const officer = G.generals.wei.find(gen => gen.name === '荀彧') ?? G.generals.wei.find(gen => gen.role !== 'ruler');
        city.prefect = hasPrefect ? officer.name : null;
        city.popQuality = 95;
        faction.res.gold = gold;
        G.reputation.wei = 98;
        G.genStatExp[officer.name] = { com: 0, war: 0, int: 0, pol: 0 };
        rollEventsV2();
        const before = status(def);
        if (!automatic) {
          if (gold < 100) {
            resolveEventChoice(-1);
            resolveEventChoice(3);
            click(option);
            resolveEventChoice(option);
            scholar.push({ before, after: status(def), gold: faction.res.gold, disabled: modal.querySelector('[onclick="resolveEventChoice(0)"]').style.pointerEvents === 'none' });
            click(2);
            continue;
          }
          click(option);
        }
        scholar.push({ after: status(def), balances: [faction.res.gold, city.popQuality, G.reputation.wei],
          exp: Object.values(G.genStatExp[officer.name]) });
      }

      const refugees = [];
      for (const chosen of [0, 1, 2]) {
        const def = initialize('refugee_influx');
        G.turn = 10;
        const valid = { turn: 9, from: 'wu', to: 'shu', cityId: 'ye' };
        G._cityChangeLog = [];
        rollEventsV2();
        refugees.push(pending());
        G._cityChangeLog = [{ ...valid, turn: 8 }, { ...valid, from: 'rebel' }, { ...valid, to: 'rebel' }, { ...valid, from: 'wei' }];
        rollEventsV2();
        refugees.push(pending());
        G._cityChangeLog = [{ ...valid, cityId: 'missing' }];
        rollEventsV2();
        refugees.push(pending());
        G._cityChangeLog = [valid];
        Object.assign(city, { pop: 100000, garrison: 100, morale: 50 });
        G.reputation.wei = 50;
        rollEventsV2();
        refugees.push([pending(), modal.textContent.includes(city.name)]);
        click(chosen);
        refugees.push([[city.pop, city.garrison, city.morale, G.reputation.wei], status(def)]);
      }

      const harvest = [];
      for (const option of [0, 1, 2]) {
        const def = initialize('harvest_bounty');
        G.seasonIdx = SEASONS.indexOf('夏');
        rollEventsV2();
        const wrongSeason = pending();
        G.seasonIdx = SEASONS.indexOf('秋');
        const { q, r } = CITY_MAP[city.id];
        const army = (fac, hq, hr) => ({ fac, hq, hr, squads: [{ troops: 100, morale: 95 }] });
        G.units = [army('wei', q, r), army('wei', q + 3, r), army('wu', q, r)];
        Object.assign(city, { storage: 100000, pop: 10000, morale: 98, _grainBonus: 0.15 });
        Math.random = () => 0.15;
        rollEventsV2();
        const wrongRoll = pending();
        Math.random = () => 0;
        rollEventsV2();
        const offered = pending();
        click(option);
        harvest.push({ wrongSeason, wrongRoll, offered, after: status(def),
          city: [city.storage, city.morale, city._grainBonus],
          armies: G.units.map(unit => unit.squads[0].morale) });
      }
      return { scholar, refugees, harvest };
    });

    assert.deepEqual(result.scholar, [
      { before: ['scholar_visit', null, null], after: ['scholar_visit', null, null], gold: 99, disabled: true },
      { after: [null, 8, 3], balances: [0, 98, 98], exp: [12.5, 12.5, 12.5, 12.5] },
      { after: [null, 8, 3], balances: [0, 100, 98], exp: [0, 0, 0, 0] },
      { after: [null, 8, 3], balances: [0, 98, 98], exp: [12.5, 12.5, 12.5, 12.5] },
      { after: [null, 8, 3], balances: [0, 95, 100], exp: [0, 0, 0, 0] },
      { after: [null, null, null], balances: [49, 95, 98], exp: [0, 0, 0, 0] },
    ]);
    assert.deepEqual(result.refugees, [
      null, null, null, ['refugee_influx', true], [[108000, 100, 47, 50], [null, 6, 3]],
      null, null, null, ['refugee_influx', true], [[100000, 100, 52, 48], [null, 6, 3]],
      null, null, null, ['refugee_influx', true], [[103000, 600, 45, 50], [null, 6, 3]],
    ]);
    assert.deepEqual(result.harvest, [
      { wrongSeason: null, wrongRoll: null, offered: 'harvest_bounty', after: [null, 8, 3], city: [85000, 98, 0.3], armies: [100, 95, 95] },
      { wrongSeason: null, wrongRoll: null, offered: 'harvest_bounty', after: [null, 8, 3], city: [100000, 98, 0.3], armies: [95, 95, 95] },
      { wrongSeason: null, wrongRoll: null, offered: 'harvest_bounty', after: [null, 8, 3], city: [90000, 100, 0.3], armies: [95, 95, 95] },
    ]);
    consoleCollector.assertClean();
    console.log('PASS scholar, refugees and harvest: gates, player options, and fast-forward results');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });

