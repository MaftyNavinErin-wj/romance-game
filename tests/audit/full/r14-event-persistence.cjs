'use strict';

const assert = require('node:assert/strict');
const { launchGame, reopenSlot, saveSlot } = require('../../visual_common');

const choice = (page, option) => page.locator(`#eventModal [onclick="resolveEventChoice(${option})"]`);

const epidemic = (page, ids) => page.evaluate(ids => ({
  turn: G.turn,
  cooldown: G._eventCooldown.plague,
  category: G._eventCatCooldown.disaster ?? null,
  marked: Object.values(G.cities).filter(city => city._plague).map(city => [city.id, city._plague]),
  cities: ids.map(id => {
    const city = G.cities[id];
    return [id, city.pop, city.popQuality, city.morale, city._plague ?? null];
  }),
}), ids);

const harvest = (page, id) => page.evaluate(cityId => {
  const city = G.cities[cityId];
  return { turn: G.turn, bonus: city._grainBonus ?? null, food: getCityProd(city).food, stock: city.storage,
    cooldown: G._eventCooldown.harvest_bounty ?? null, category: G._eventCatCooldown.daily ?? null };
}, id);

const advance = (page) => page.evaluate(async () => {
  Math.random = () => 0.1;
  _fastForward = true;
  try {
    await nextTurn();
  } finally {
    _fastForward = false;
  }
});

async function run(launch = launchGame) {
  const { browser, context, page: first, consoleCollector } = await launch('r14-event-persistence', context => context.route('https://fonts.googleapis.com/**', route =>
    route.fulfill({ contentType: 'text/css', body: '' })));
  let page = first;
  const reloadErrors = [];
  context.on('page', fresh => fresh.on('pageerror', error => reloadErrors.push(error.message)));
  try {
    await page.locator('#titleScreen .primary').click();
    await page.locator("[onclick=\"onScenarioSelect('214')\"]").click();
    await page.locator("[onclick=\"startAs('wei','214')\"]").click();
    const ids = await page.evaluate(() => {
      if (document.getElementById('tutOverlay')) closeTutorial();
      G.turn = 16;
      G.seasonIdx = SEASONS.indexOf('夏');
      G.units = [];
      G._eventCooldown = Object.fromEntries(EVENT_DEFS.filter(def => def.id !== 'plague').map(def => [def.id, 100]));
      G._eventCatCooldown = {};
      Math.random = () => 0;
      rollEventsV2();
      const city = G._pendingEvent.ctx.city;
      ensureCityNeighbors();
      const second = G.cities[G._cityNeighbors[city.id][0]];
      for (const c of [city, second]) {
        c.fac = G.playerFac;
        c.pop = 100000;
        c.popQuality = 65;
        c.morale = 75;
        c.storage = 1000000;
      }
      return [city.id, second.id];
    });
    await choice(page, 2).click();
    const initial = await epidemic(page, ids);
    assert.equal(initial.turn, 16);
    assert.equal(initial.cooldown, 12);
    assert.equal(initial.category, 3);
    assert.deepEqual(initial.cities[0][4], { turn: 16, hopsLeft: 2 });
    assert.equal(initial.cities[0][2], 50);
    await saveSlot(page, 1);

    async function followEpidemic(current) {
      const trace = [];
      for (let i = 0; i < 3; i++) {
        await advance(current);
        trace.push(await epidemic(current, ids));
      }
      return trace;
    }
    const live = await followEpidemic(page);
    assert.deepEqual(live.map(point => [point.turn, point.cooldown, point.category]), [[17, 11, 2], [18, 10, 1], [19, 9, null]]);
    assert.equal(live[0].cities[0][4], null);
    assert.deepEqual(live[0].cities[1][4], { turn: 17, hopsLeft: 1 });
    assert.equal(live[1].cities[1][4], null);
    assert.deepEqual(live[1].marked, [[ids[0], { turn: 18, hopsLeft: 0 }]]);
    assert.ok(live[0].cities[1][1] < initial.cities[1][1]);
    assert.ok(live[1].cities[0][1] < live[0].cities[0][1]);
    assert.deepEqual(live[2].marked, live[1].marked);
    page = await reopenSlot(page, 1);
    assert.deepEqual(await epidemic(page, ids), initial);
    assert.deepEqual(await followEpidemic(page), live);

    const cityId = await page.evaluate(() => {
      delete G._eventCooldown.harvest_bounty;
      G._eventCatCooldown.daily = 0;
      Math.random = () => 0;
      rollEventsV2();
      return G._pendingEvent.ctx.city.id;
    });
    const before = await harvest(page, cityId);
    await choice(page, 1).click();
    const chosen = await harvest(page, cityId);
    assert.equal(chosen.turn, 19);
    assert.equal(chosen.bonus, 0.15);
    assert.equal(chosen.stock, before.stock);
    assert.equal(chosen.cooldown, 8);
    assert.equal(chosen.category, 3);
    assert.ok(chosen.food >= Math.floor(before.food * 1.15) && chosen.food <= Math.floor(before.food * 1.15) + 1);

    await saveSlot(page, 2);
    async function followHarvest(current) {
      const trace = [];
      for (let i = 0; i < 3; i++) {
        await advance(current);
        trace.push(await harvest(current, cityId));
      }
      return trace;
    }
    const crop = await followHarvest(page);
    assert.deepEqual(crop.map(({ turn, bonus, cooldown, category }) => [turn, bonus, cooldown, category]),
      [[20, 0.15, 7, 2], [21, 0.15, 6, 1], [22, 0.15, 5, null]]);
    page = await reopenSlot(page, 2);
    assert.deepEqual(await harvest(page, cityId), chosen);
    assert.deepEqual(await followHarvest(page), crop);
    consoleCollector.assertClean();
    assert.deepEqual(reloadErrors, []);
    console.log(JSON.stringify({ epidemic: live, harvest: crop }));
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
