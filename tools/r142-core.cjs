'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

const unrest = battleCase('r142-core-unrest-resolution', async page => {
  const results = await page.evaluate(() => {
    const def = EVENT_DEFS.find(event => event.id === 'gentry_unrest');
    const city = G.cities.xuchang;
    const fid = G.playerFac;
    const samples = [];
    for (const outcome of ['recovered', 'captured', 'unresolved']) {
      city.fac = fid;
      city.gentry = 19;
      city.garrison = 100;
      city.morale = 70;
      city.pop = 1000;
      def.choices({ fid, city, localGentryGens: [] })[2].effect();
      const promise = G._eventPromises.at(-1);
      G.turn = promise.deadline + 1;
      if (outcome === 'recovered') city.gentry = 30;
      if (outcome === 'captured') city.fac = 'shu';
      checkEventPromises();
      samples.push([city.garrison, city.morale, city.pop, G._eventPromises.length]);
    }
    return samples;
  });
  assert.deepEqual(results, [[100, 70, 1000, 0], [100, 70, 1000, 0], [0, 45, 950, 0]]);
});

const aftermath = battleCase('r142-core-aftermath-report-order', async page => {
  const result = await page.evaluate(async () => {
    battleFixture.stage();
    const city = Object.values(G.cities).find(c => c.fac === G.playerFac);
    const modal = document.getElementById('genericModal');
    const start = G.turn;
    G._pendingSiegeAftermath = [city.id];
    const report = {};
    // Isolate the guard for a report coexisting with siege aftermath during fast forward.
    _battleReports.push(report);
    _fastForward = true;
    await nextTurn();
    const waiting = [G.turn - start, G._pendingSiegeAftermath[0], modal.dataset.siegeAftermath ?? null];
    const sameReport = _battleReports.pop() === report;
    _fastForward = false;
    await nextTurn();
    const shown = [G.turn - start, G._pendingSiegeAftermath[0], modal.dataset.siegeAftermath ?? null];
    return { city: city.id, waiting, sameReport, shown };
  });
  assert.deepEqual(result.waiting, [0, result.city, null]);
  assert.equal(result.sameReport, true);
  assert.deepEqual(result.shown, [0, result.city, result.city]);
});

const legacyBacking = battleCase('r142-core-190-legacy-backing', async page => {
  const result = await page.evaluate(async () => {
    startAs('caocao', '190');
    const expected = getScenarioFactions().slice();
    const player = G.playerFac;
    await saveToSlot(1);
    const key = SAVE_KEY_PREFIX + 1;
    const raw = JSON.parse((await _store.get(key)).value);
    for (const field of ['facIdentity', '_wildGenDefs', 'scenarioId', 'genNaturalDeathTurn']) delete raw[field];
    await _store.set(key, JSON.stringify(raw));
    startAs('wei', '214');
    const loaded = await loadFromSlot(1);
    return {
      loaded, scenarioId: G.scenarioId, player, loadedPlayer: G.playerFac,
      expected, factions: getScenarioFactions().slice(),
      identity: !!getFactionIdentity(player), wild: Object.keys(G._wildGenDefs).length,
      ages: Object.keys(G.genNaturalDeathTurn).length,
    };
  });
  assert.equal(result.loaded, true);
  assert.equal(result.scenarioId, '190');
  assert.equal(result.loadedPlayer, result.player);
  assert.deepEqual(result.factions, result.expected);
  assert.ok(result.identity && result.wild && result.ages);
});

async function run(launch) {
  for (const audit of [unrest, aftermath, legacyBacking]) await audit(launch);
}

module.exports = { run };
