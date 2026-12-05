'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launchGame, saveSlot, reopenSlot } = require('../visual_common');
const seedrandom = require('../vendor/seedrandom');

const seedSource = fs.readFileSync(require.resolve('../vendor/seedrandom'), 'utf8');
const scenario = process.argv[2] || '214';
const seed = process.argv[3] || 'rules-A';
const blocks = Number(process.argv[4] || 5);
assert.ok(['190', '214'].includes(scenario));
assert.ok(Number.isSafeInteger(blocks) && blocks > 0);

async function seedPage(page, label) {
  await page.addScriptTag({
    content: `(() => { const module = { exports: {} }; ${seedSource}
      Math.random = module.exports(${JSON.stringify(label)}); })();`,
  });
}

function snapshot(page) {
  return page.evaluate(() => ({
    turn: G.turn,
    faction: G.playerFac,
    gold: Object.fromEntries(Object.entries(G.factions).map(([id, f]) => [id, f.res.gold])),
    cities: Object.fromEntries(Object.entries(G.cities).map(([id, c]) => [id, [c.fac, c.storage]])),
    armies: G.units.map(u => [u.id, u.fac, u.squads.map(s => [s.genName, s.troops])]),
    transfers: G.transfers.map(t => [t.from, t.to, t.amount, t.turnsLeft]),
    event: G._pendingEvent?.def?.id ?? null,
    queue: (G._eventQueue || []).map(e => e.def.id),
    occupation: G._pendingSiegeAftermath || [],
  }));
}

function verify(state) {
  assert.ok(Object.keys(state.cities).length && state.armies.length, 'empty game state');
  for (const [id, gold] of Object.entries(state.gold)) assert.ok(Number.isFinite(gold), `gold: ${id}=${gold}`);
  for (const [id, [, stock]] of Object.entries(state.cities)) {
    assert.ok(Number.isFinite(stock) && stock >= 0, `storage: ${id}=${stock}`);
  }
  for (const [id, , squads] of state.armies) {
    for (const [name, n] of squads) assert.ok(Number.isFinite(n) && n >= 0, `troops: ${id}/${name}=${n}`);
  }
}

async function run() {
  const { browser, page: first, artifactDir } = await launchGame('high_risk_sequences');
  let page = first;
  let lastSlot = 0;
  const trace = [];
  const choose = seedrandom(seed);
  const faction = scenario === '190' ? 'caocao' : 'wei';
  try {
    await seedPage(page, scenario + seed);
    await page.locator('#titleScreen .primary').click();
    await page.locator(`[onclick="onScenarioSelect('${scenario}')"]`).click();
    await page.locator(`[onclick="startAs('${faction}','${scenario}')"]`).click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
    let state = await snapshot(page);
    verify(state);
    for (let i = 0; i < blocks; i++) {
      const step = choose() < 0.5 ? 5 : 10;
      trace.push([state.turn, 'advance', step]);
      await page.locator('.tab[onclick*="stats"]').click();
      await page.locator('#ffSelect').selectOption(String(step));
      await page.locator('#btnFastForward').click();
      await page.waitForFunction(() => !_fastForward && !document.getElementById('btnTurn').disabled);
      const before = await snapshot(page);
      assert.equal(before.turn, state.turn + step, 'advance was interrupted; inspect pending decisions or victory');
      verify(before);
      const slot = i % 2 + 1;
      trace.push([before.turn, 'save and reopen', slot]);
      await saveSlot(page, slot);
      lastSlot = slot;
      page = await reopenSlot(page, slot);
      await seedPage(page, scenario + seed + '-' + i);
      state = await snapshot(page);
      assert.deepEqual(state, before, 'cold load changed a monitored field');
    }
    console.log(JSON.stringify({ scenario, seed, checkpoints: blocks, finalTurn: state.turn, trace }));
  } catch (error) {
    console.error(JSON.stringify({ scenario, seed, trace }));
    if (lastSlot && !page.isClosed()) {
      const save = await page.evaluate(async slot => (await _store.get(SAVE_KEY_PREFIX + slot))?.value, lastSlot);
      if (save) {
        const name = `last-slot-${scenario}-${encodeURIComponent(seed)}.json`;
        const output = path.join(artifactDir, name);
        fs.writeFileSync(output, save);
        console.error('Last checkpoint: ' + output);
      }
    }
    throw error;
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
