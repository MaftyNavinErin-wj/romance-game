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
    prisoners: G._pendingPrisoners ?? [],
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

// These choices keep the seeded run moving through the same controls a player sees.
async function resolveDecisions(page, phase, trace) {
  for (let count = 0; count < 40; count++) {
    const handle = await page.waitForFunction(() => {
      const selected = _activeCourtCouncil?.selected ?? [];
      const required = (_activeCourtCouncil?.proposals.length ?? 0) >= 3 ? 2 : 1;
      const controls = [
        ['prisoner', "#prisonerModal button[onclick^=\"playerDisposePrisoner('release'\"]"],
        ['event', '#eventModalBody [onclick^="resolveEventChoice"]'],
        ['ceremony', '#crm-confirm:not(:disabled)'],
        ['ceremony selection', '#ceremonyModal .crm-cb:not(:checked)'],
        ['battle confirmation', '#bcBtnFight'],
        ['battle report', '#battleModal [onclick="closeBattleModal()"]'],
        ['court council', selected.length === required ? '#_courtBtnOk' : '#courtModal .court-card'],
        ['peace offer', '#genericModal [onclick^="rejectPeaceOffer"]'],
        ['vassal offer', '#genericModal[data-vassal-offer] button[value="reject"], #genericModal[data-vassal-offer] button[onclick^="closeModal()"]'],
        ['siege arrival', "#siegeArrivalModal [onclick^=\"_siegeArrivalChoice('siege'\"]"],
        ['siege aftermath', "#genericModal [onclick$=\",'pacify')\"]"],
      ];
      for (const [kind, selector] of controls) {
        const available = [...document.querySelectorAll(selector)].map((element, index) => ({ element, index }))
          .filter(({ element, index }) => {
            if (element.disabled || (selector === '#courtModal .court-card' && selected.includes(index))) return false;
            const { x, y, width, height } = element.getBoundingClientRect();
            return width > 0 && height > 0 && element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
          });
        const preferred = kind === 'event' && available.find(({ element }) => /暂缓|推迟/.test(element.innerText));
        const item = preferred || available[0];
        if (item) return { kind, selector, index: item.index, turn: G.turn,
          label: item.element.innerText.trim().split('\n')[0], prisoners: G._pendingPrisoners ?? [] };
      }
      const waiting = G._pendingEvent || G._eventQueue.length || G._pendingCeremony ||
        _currentBattleConfirm || _pendingBattleConfirms.length || _currentBattleReport ||
        _battleReports.length || _activeCourtCouncil || _activePeaceOffer || _activeVassalOffer ||
        G._pendingPrisoners?.length || G._pendingSiegeAftermath?.length;
      return waiting ? false : { complete: true };
    }, null, { timeout: 15000 });
    const action = await handle.jsonValue();
    await handle.dispose();
    if (action.complete) return;
    const [prisoner, ...remaining] = action.prisoners;
    trace.push([action.turn, phase, action.kind, action.label, (action.kind === 'prisoner' ? prisoner?.name : null)]);
    if (action.kind === 'prisoner') {
      assert.ok(prisoner, 'visible release control without a queued prisoner');
      await page.locator('#prisonerModal').getByText(prisoner.name, { exact: true }).waitFor();
    }
    await page.locator(action.selector).nth(action.index).click();
    const after = await page.evaluate(() => ({ turn: G.turn, prisoners: G._pendingPrisoners ?? [] }));
    assert.equal(after.turn, action.turn, action.kind + ' advanced the turn');
    if (action.kind === 'prisoner') {
      assert.deepEqual(after.prisoners, remaining, 'release must consume only the displayed queue head');
      trace.push([after.turn, 'released', prisoner.name, after.prisoners.map(item => item.name)]);
    }
  }
  assert.fail('Decision queue did not settle at ' + phase);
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
      await resolveDecisions(page, 'before fast-forward', trace);
      state = await snapshot(page);
      const step = choose() < 0.5 ? 5 : 10;
      trace.push([state.turn, 'advance', step]);
      await page.locator('.tab[onclick*="stats"]').click();
      await page.locator('#ffSelect').selectOption(String(step));
      await page.locator('#btnFastForward').click();
      await page.waitForFunction(() => !_fastForward && !document.getElementById('btnTurn').disabled);
      await resolveDecisions(page, 'before checkpoint', trace);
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
