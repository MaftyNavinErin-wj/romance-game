'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { prepare } = require('../../player_event_matrix');

async function run(page, defer) {
  await page.locator('#titleScreen .primary').click();
  await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
  await page.locator('[onclick="startAs(\'wu\',\'214\')"]').click();
  if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
  await page.evaluate(prepare, { id: 'gentry_pressure', choiceIndex: 3 });
  const fixture = await page.evaluate(() => {
    G.units = [];
    G.turn = 20;
    for (const fid of ['wei', 'shu']) G.factions[fid]._eliminated = true;
    G._eventCooldown = Object.fromEntries(EVENT_DEFS.filter(def => def.id !== 'gentry_pressure').map(def => [def.id, 99]));
    rollEventsV2();
    const { facId, noOfficeGens } = G._pendingEvent.ctx;
    const name = noOfficeGens[0];
    const ruler = getFactionRuler('wu');
    G.genJoinSource[name] = 'founding';
    G.genLoyalty[name] = G.loyaltyAccum[name] = 80;
    const labels = getGenFactions(name, 'wu');
    const primary = getGenFaction(name, 'wu');
    return { name, ruler, labels, primary, key: facId + '_wu' };
  });
  if (defer) {
    const delay = page.locator('#eventModal [onclick="resolveEventChoice(3)"]');
    assert.match(await delay.textContent(), /-0\.3[\s\S]*12/);
    await delay.click();
  } else {
    await page.evaluate(() => {
      G._pendingEvent = null;
      document.getElementById('eventModal').style.display = 'none';
    });
  }
  const state = await page.evaluate(async ({ fixture, defer }) => {
    const { name, ruler, key } = fixture;
    // Isolate the event from other scripted choices while retaining the production turn and loyalty flows.
    triggerCourtCouncil = () => {};
    G._eventCooldown.gentry_pressure = 99;
    Math.random = () => 0.82;
    const preview = n => calcLoyaltyDelta(n, 'wu').items.filter(item => item.label.includes('\u903c\u5bab')).map(item => item.val);
    const real = calcLoyaltyDelta;
    let settlement;
    calcLoyaltyDelta = (n, fid) => {
      const result = real(n, fid);
      if (n === name && fid === 'wu') settlement = { before: G.loyaltyAccum[name], total: result.total };
      return result;
    };
    const rounds = [];
    let persisted = null;
    try {
      for (let i = 0; i < 13; i++) {
        const shown = preview(name);
        const unaffected = preview(ruler);
        await fastForwardTurns(1);
        rounds.push({
          ...settlement, shown, unaffected, actual: G.loyaltyAccum[name], displayed: G.genLoyalty[name],
          remaining: G._factionLoyaltyDecay[key]?.remaining ?? 0,
        });
        if (i === 5 && defer) {
          _deserializeG(_serializeG());
          persisted = [G.loyaltyAccum[name], G._factionLoyaltyDecay[key]?.remaining];
        }
      }
    } finally {
      calcLoyaltyDelta = real;
    }
    return { rounds, persisted };
  }, { fixture, defer });
  assert.deepEqual(fixture.labels, ['founding', 'gentry_jiangdong']);
  assert.equal(fixture.primary, 'founding');
  for (const [i, row] of state.rounds.entries()) {
    const active = defer && i < 12;
    assert.deepEqual(row.shown, active ? [-0.3] : []);
    assert.deepEqual(row.unaffected, []);
    assert.equal(row.remaining, active ? 11 - i : 0);
    assert.ok(Math.abs(row.actual - (row.before + row.total)) < 1e-9, JSON.stringify(row));
    assert.equal(row.displayed, Math.round(row.actual));
  }
  if (defer) assert.deepEqual(state.persisted, [state.rounds[5].actual, 6]);
  else assert.equal(state.persisted, null);
  return { fixture, ...state };
}

(async () => {
  const { browser, page, consoleCollector } = await launchGame('gentry-pressure-decay', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    const control = await run(page, false);
    await page.reload();
    const deferred = await run(page, true);
    assert.equal(deferred.fixture.name, control.fixture.name);
    for (const [i, row] of deferred.rounds.entries()) {
      assert.ok(Math.abs(row.total - control.rounds[i].total + (i < 12 ? 0.3 : 0)) < 1e-9);
      assert.ok(Math.abs(row.actual - control.rounds[i].actual + Math.min(i + 1, 12) * 0.3) < 1e-9);
    }
    console.log(JSON.stringify({
      name: deferred.fixture.name, initialDelta: control.rounds[0].total,
      finalControl: control.rounds[11].actual, finalDeferred: deferred.rounds[11].actual, persisted: deferred.persisted,
    }));
    consoleCollector.assertClean();
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
