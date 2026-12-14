'use strict';

const assert = require('node:assert/strict');
const { launchGame, reopenSlot, saveSlot, start214ShuViaClicks } = require('../../visual_common');

function state(page) {
  return page.evaluate(() => ({
    turn: G.turn,
    active: G._pendingEvent?.def.id ?? null,
    settledAt: G._eventFired?.three_kingdoms_settled ?? null,
    cooldown: G._eventCooldown.three_kingdoms_settled ?? null,
    bilateral: ['wei-shu', 'shu-wei', 'wei-wu', 'wu-wei', 'shu-wu', 'wu-shu']
      .map(key => G.diplo[key]?.rel ?? null),
    cities: ['wei', 'shu', 'wu', 'rebel'].map(fid => Object.values(G.cities).find(c => c.fac === fid).morale),
    armies: ['wei', 'shu', 'wu', 'rebel'].map(fid => G.units.find(u => u.fac === fid).squads[0].morale),
  }));
}

async function run(launch = launchGame) {
  const { browser, context, page: first, consoleCollector } = await launch('r38-event-diplomacy-persistence',
    context => context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  let page = first;
  const reloadErrors = [];
  context.on('page', fresh => fresh.on('pageerror', error => reloadErrors.push(error.message)));
  try {
    await start214ShuViaClicks(page);
    const eligibility = await page.evaluate(() => {
      const id = 'three_kingdoms_settled';
      const factions = ['wei', 'shu', 'wu'];
      G._eventCooldown = Object.fromEntries(EVENT_DEFS.filter(event => event.id !== id).map(event => [event.id, 100]));
      G._eventCatCooldown = {};
      G._cityChangeLog = [];
      const cities = Object.values(G.cities);
      cities.forEach((city, index) => {
        city.fac = index < 30 ? factions[Math.floor(index / 10)] : 'rebel';
        city.morale = index === 0 ? 98 : 60;
      });
      for (const fid of factions) G.units.find(u => u.fac === fid).squads[0].morale = fid === 'wei' ? 97 : 60;
      G.units.push(createUnit({ fac: 'rebel', spawnCityId: cities[30].id,
        squads: [{ genName: null, type: 'light', troops: 200, maxTroops: 200, morale: 60 }] }));
      G.diplo['wei-shu'].rel = -10;
      G.diplo['shu-wei'].rel = 20;
      G.diplo['wei-wu'].rel = 35;
      G.diplo['shu-wu'].rel = 20;
      G.turn = 71;
      rollEventsV2();
      const beforeDate = G._pendingEvent === null;
      G.turn = 72;
      const nonPlayer = EVENT_DEFS.find(event => event.id === id).condition('wei');
      G.diplo['wei-shu'].rel = -11;
      rollEventsV2();
      const belowRelation = G._pendingEvent === null;
      G.diplo['wei-shu'].rel = -10;
      rollEventsV2();
      return [beforeDate, nonPlayer, belowRelation, G._pendingEvent?.def.id];
    });
    assert.deepEqual(eligibility, [true, false, true, 'three_kingdoms_settled']);

    await saveSlot(page, 1);
    const pending = await state(page);
    assert.equal(pending.settledAt, null);
    page = await reopenSlot(page, 1);
    assert.deepEqual(await state(page), pending);
    // Preserve the playable offer and exercise records missing from a legacy relationship table.
    await page.evaluate(() => {
      delete G.diplo['wei-wu'].rel;
      delete G.diplo['wu-shu'];
    });
    await page.locator('#eventModal [onclick="resolveEventChoice(0)"]').click();
    const settled = await state(page);
    assert.deepEqual(settled, {
      turn: 72, active: null, settledAt: 72, cooldown: 9999,
      bilateral: [8, 8, null, pending.bilateral[3], 29, null],
      cities: [100, 65, 65, 60], armies: [100, 65, 65, 60],
    });
    await saveSlot(page, 2);
    page = await reopenSlot(page, 2);
    assert.deepEqual(await state(page), settled);
    await page.evaluate(() => {
      delete G._eventCooldown.three_kingdoms_settled;
      delete G._eventCatCooldown.diplomacy;
      rollEventsV2();
    });
    assert.deepEqual(await state(page), { ...settled, cooldown: null });
    assert.deepEqual(reloadErrors, []);
    consoleCollector.assertClean();
    console.log('PASS r38-event-diplomacy-persistence');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
