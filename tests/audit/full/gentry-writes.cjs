'use strict';

const assert = require('node:assert/strict');
const { launchGame, saveSlot, reopenSlot } = require('../../visual_common');

const cases = [
  ['214', 'wei', 'drought', 0], ['214', 'wei', 'drought', 1],
  ['214', 'wei', 'drought', 1, { nearFloor: true }],
  ['190', 'caocao', 'plague', 0], ['214', 'wu', 'flood', 0],
  ...['pacify', 'loot', 'massacre'].map(choice => ['214', 'shu', 'aftermath', choice]),
  ['214', 'wei', 'gentry_offer', 0],
];

async function runCase(scenario, fid, eventId, option, { untreated = false, nearFloor = false } = {}) {
  const { browser, page } = await launchGame('bottom_up_county_evidence');
  try {
    await page.locator('#titleScreen .primary').click();
    await page.locator(`[onclick="onScenarioSelect('${scenario}')"]`).click();
    await page.locator(`[onclick="startAs('${fid}','${scenario}')"]`).click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();

    const cityId = await page.evaluate(({ eventId, untreated, nearFloor }) => {
      const fid = G.playerFac;
      if (eventId === 'aftermath') {
        const cityId = 'shangyong';
        G.cities[cityId].fac = fid;
        G._pendingSiegeAftermath = [cityId];
        _showPendingSiegeAftermath();
        return cityId;
      }
      const def = EVENT_DEFS.find(d => d.id === eventId);
      if (def.season) G.seasonIdx = SEASONS.indexOf(def.season[0]);
      Math.random = () => 0;
      const ctx = def.condition(fid);
      if (!ctx?.city) throw Error('No eligible city: ' + eventId);
      if (nearFloor) {
        ctx.city.counties.forEach((county, index) => { county.loyalty = index === 0 ? 0 : 2; });
        ctx.city.gentry = _aggregateGentry(ctx.city);
      }
      const displayed = untreated ? {
        ...def,
        choices(context) {
          return def.choices(context).map(choice => ({ ...choice, effect() {} }));
        },
      } : def;
      G._eventQueue.push({ def: displayed, fid, ctx: { ...ctx, fid }, forPlayer: true });
      _popEventQueue();
      return ctx.city.id;
    }, { eventId, untreated, nearFloor });

    const read = p => p.evaluate(id => {
      const c = G.cities[id];
      return { city: c.name, turn: G.turn, support: c.gentry, weighted: _aggregateGentry(c),
        pop: c.pop, gold: G.factions[G.playerFac].res.gold, grain: c.storage,
        stage: getStage(c.fac), counties: c.counties.map(co => co.loyalty) };
    }, cityId);
    const before = await read(page);
    const button = eventId === 'aftermath'
      ? page.locator(`#genericModalBody button[onclick*="'${option}'"]`)
      : page.locator(`#eventModal [onclick="resolveEventChoice(${option})"]`);
    const preview = await button.innerText();
    await button.click();
    const after = await read(page);
    await saveSlot(page, 1);
    let nextTurnSupport;
    if (eventId === 'drought' || eventId === 'plague') {
      await page.evaluate(() => { Math.random = () => 0.99; });
      await page.locator('#btnTurn').click();
      await page.waitForFunction(() => G.turn === 2 && !document.getElementById('btnTurn').disabled);
      nextTurnSupport = (await read(page)).support;
    }
    const loaded = await reopenSlot(page, 1);
    const restored = await read(loaded);
    const record = { scenario, fid, eventId, option, untreated, nearFloor, preview, before, after, restored, nextTurnSupport };
    console.log(JSON.stringify(record));
    assert.equal(before.turn, restored.turn);
    assert.equal(before.weighted, before.support);

    assert.equal(after.gold, restored.gold);
    assert.equal(after.pop, restored.pop);
    assert.equal(after.grain, restored.grain);
    const deltas = {
      drought: [5, -15], plague: [3], flood: [-5], gentry_offer: [8],
      aftermath: {pacify: 5, loot: -15, massacre: -40},
    };
    const bounds = eventId === 'gentry_offer' && before.stage === 'warlord' ? [25, 70] : [0, 100];
    const delta = untreated ? 0 : deltas[eventId][option];
    assert.deepEqual(after.counties, before.counties.map(loyalty =>
      Math.max(bounds[0], Math.min(bounds[1], loyalty + delta))));
    assert.equal(after.support, after.weighted);
    assert.equal(restored.support, after.support);
    assert.deepEqual(restored.counties, after.counties);
    if (eventId === 'drought') {
      assert.ok(Math.abs(nextTurnSupport - after.support) < 2);
      if (nearFloor) {
        assert.equal(before.support, 1.4);
        assert.equal(after.support, 0);
        assert.ok(preview.includes('豪族-1.4'));
      } else {
        assert.ok(preview.includes(option === 0 ? '豪族+5' : '豪族-15'));
      }
    }
    return record;
  } finally {
    await browser.close();
  }
}


async function runBoundaries() {
  const { browser, page } = await launchGame('county_support_boundaries');
  try {
    await page.locator('#titleScreen .primary').click();
    await page.locator("[onclick=\"onScenarioSelect('214')\"]").click();
    await page.locator("[onclick=\"startAs('wei','214')\"]").click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();

    const result = await page.evaluate(() => {
      const legacy = {fac: 'wei', gentry: 0};
      changeCityGentry(legacy, 5);

      const riot = Object.values(G.cities).find(city => city.fac === 'wei' && city.counties.length > 1);
      riot.counties.forEach(county => { county.loyalty = 20; });
      riot.gentry = _aggregateGentry(riot);
      G._eventPromises.push({fid: 'wei', type: 'C4_unrest', deadline: G.turn - 1, _c4data: {cityId: riot.id}});
      checkEventPromises();
      const riotState = {id: riot.id, support: riot.gentry, weighted: _aggregateGentry(riot), garrison: riot.garrison};

      ensureCityNeighbors();
      const target = Object.values(G.cities).find(city => city.fac !== 'wei' && city.fac !== 'rebel'
        && city.counties.length && getAiPersonality(city.fac).diploAggro < 0.5);
      const source = G.cities[G._cityNeighbors[target.id][0]];
      G._cityNeighbors[source.id] = [target.id];
      source._plague = {turn: G.turn, hopsLeft: 2};
      Math.random = () => 0;
      const gold = G.factions[target.fac].res.gold;
      const expected = target.counties.map(county => Math.min(100, county.loyalty + 3));
      processPlagueSpreads();
      return {legacy: legacy.gentry, riot: riotState, spread: {
        actual: target.counties.map(county => county.loyalty), expected,
        goldSpent: gold - G.factions[target.fac].res.gold,
        support: target.gentry, weighted: _aggregateGentry(target),
      }};
    });
    assert.equal(result.legacy, 5);
    assert.deepEqual(result.riot, {id: result.riot.id, support: 0, weighted: 0, garrison: 0});
    assert.deepEqual(result.spread.actual, result.spread.expected);
    assert.equal(result.spread.goldSpent, 300);
    assert.equal(result.spread.support, result.spread.weighted);

    const acknowledgement = page.locator('#eventModal [onclick="resolveEventChoice(0)"]');
    if (await acknowledgement.isVisible()) await acknowledgement.click();
    await saveSlot(page, 1);
    const loaded = await reopenSlot(page, 1);
    assert.equal(await loaded.evaluate(id => G.cities[id].gentry, result.riot.id), 0);
    console.log(JSON.stringify(result));
  } finally {
    await browser.close();
  }
}

(async () => {
  await runBoundaries();
  for (const args of cases) {
    const treated = await runCase(...args);
    if (treated.eventId !== 'plague') continue;
    const control = await runCase(...args, { untreated: true });
    assert.equal(treated.before.city, '陈留');
    assert.equal(treated.before.support, control.before.support);
    assert.equal(treated.after.support, control.after.support + 3);
    assert.ok(treated.nextTurnSupport > control.nextTurnSupport);
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
