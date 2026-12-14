'use strict';

const assert = require('node:assert/strict');
const { launchGame, reopenSlot, saveSlot } = require('../../visual_common');

const confirm = '#battleConfirmModal';
const fight = '#bcBtnFight';
const reportClose = '#battleModal button[onclick="closeBattleModal()"]';
const headerSave = 'button[title="存档/读档"]';
const slot = '.save-slot[data-slot="1"]';

async function stage(page, playerAttacks, naval) {
  await page.locator('#titleScreen .primary').click();
  await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
  await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
  if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();

  return page.evaluate(({ playerAttacks, naval }) => {
    const eligible = p => !!HEX_TERRAIN[hkey(p.col, p.row)] && !HEX_CITY[hkey(p.col, p.row)];
    const terrain = p => getTerrainAt(p.col, p.row);
    const water = p => isWaterHex(p.col, p.row);
    const neighbors = p => hexNeighbors(p.col, p.row).filter(eligible);
    let layout;
    for (const land of Object.keys(HEX_TERRAIN).map(hparse).filter(eligible)) {
      if (terrain(land) !== 'forest') continue;
      const wet = neighbors(land).find(p => water(p) && neighbors(p).some(q => terrain(q) === 'plain'));
      const plain = wet && neighbors(wet).find(p => terrain(p) === 'plain');
      if (!plain) continue;
      const defended = naval ? wet : land;
      const support = naval ? land : wet;
      // On the player's attack path the clicked defender occupies the second slot.
      const origin = neighbors(defended).find(p => (naval ? water(p) : !water(p) && terrain(p) !== 'plain' && getHexMoveCost(p.col, p.row, 'heavy', false) < 999) &&
        [support, plain].every(q => hexDist(p.col, p.row, q.col, q.row) > 0));
      if (!origin || !hexAstar(origin.col, origin.row, defended.col, defended.row, 'heavy', 'wei')) continue;
      layout = { origin, defended, support, plain };
      break;
    }
    if (!layout) throw Error('No coastal contact fixture');
    const { origin, defended, support, plain } = layout;
    const atkFac = playerAttacks ? 'wei' : 'shu';
    const defFac = playerAttacks ? 'shu' : 'wei';
    const army = (fac, name, type, troops, p) => Object.assign(createUnit({
      fac, spawnCityId: fac === 'wei' ? 'xuchang' : 'chengdu',
      squads: [{ genName: name, type, troops, maxTroops: troops, morale: 80 }],
    }), { hq: p.col, hr: p.row, status: 'halt', mobilizingTurns: 0, _apRemaining: 10 });
    const lead = army(atkFac, playerAttacks ? '张辽' : '赵云', 'heavy', 6000, origin);
    const wing = army(atkFac, playerAttacks ? '曹仁' : '魏延', 'light', 2700, plain);
    const first = army(defFac, playerAttacks ? '黄忠' : '夏侯惇', 'archer', 2700, support);
    const second = army(defFac, playerAttacks ? '关羽' : '夏侯渊', 'heavy', 6000, defended);

    if (playerAttacks) first._retreatedThisTurn = true; // Keep AI in the actual battle resolver.
    const defenders = playerAttacks ? [first, second] : [second, first];
    G.units = [wing, lead, ...defenders];
    G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
    Object.assign(G.factions.wei.res, { gold: 20000, wood: 20000 });
    G.logs = [];
    updateFog(G.playerFac);
    return {
      playerAttacks, naval, layout,
      atk: [wing, lead].filter(u => [lead, ...defenders].some(v => unitsContact(u, v))).map(u => u.id),
      def: defenders.map(u => u.id),
      lead: lead.id, named: playerAttacks ? second.id : null,
      terrain: naval ? 'water' : terrain(origin),
    };
  }, { playerAttacks, naval });
}

async function snapshot(page) {
  return page.evaluate(() => ({
    turn: G.turn,
    relation: G.diplo['wei-shu'].rel,
    res: Object.fromEntries(['wei', 'shu'].map(fac =>
      [fac, ['gold', 'wood'].map(key => G.factions[fac].res[key])])),
    units: G.units.map(u => ({
      id: u.id, position: [u.hq, u.hr], status: u.status, ap: u._apRemaining, exp: u.exp, level: u.level,
      naval: !!u._isNavalBattle,
      squads: u.squads.map(s => ({
        name: s.genName, type: s.type, troops: s.troops, morale: s.morale,
        naval: !!s._navalApt, fire: s._fireDebuff ?? null,
      })),
    })),
  }));
}

const slotValue = page => page.evaluate(async () => (await _store.get(SAVE_KEY_PREFIX + 1))?.value);

async function blockedSave(page, saved) {
  assert.equal(await page.locator(headerSave).evaluate(button => {
    const box = button.getBoundingClientRect();
    return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === button;
  }), false);
  // Keyboard activation reaches the actual header control behind the pointer-blocking modal.
  await page.locator(headerSave).press('Enter');
  await page.locator(slot).click();
  page.once('dialog', dialog => dialog.accept());
  await page.locator('#spBtnAction').click();
  await page.getByText('请先完成战前确认再存档', { exact: true }).waitFor();
  assert.equal(await slotValue(page), saved);
  await page.locator('#saveOverlay button[onclick="closeSaveLoadPanel()"]').click();
  await page.locator('#saveOverlay').waitFor({ state: 'detached' });
  await page.locator(confirm).waitFor();
}

async function play(page, fixture, saved) {
  if (await page.locator(confirm).isVisible()) throw Error('Unexpected confirmation before contact');
  await page.evaluate(() => {
    // Keep presentation fast while retaining the real battle and report routines.
    _playDuelPreludeAnim = _playBattleCollisionAnim = _playNavalBattleAnim = async () => {};
    window.contactTrace = { preview: [], resolved: [], duels: [], fires: [] };
    const odds = getStrengthLabel;
    getStrengthLabel = (atk, def) => {
      contactTrace.preview.push([atk, def]);
      return odds(atk, def);
    };
    const resolve = resolveBattle;
    resolveBattle = (a, d, terrain, ...args) => {
      contactTrace.resolved.push({ atk: a.map(u => u.id), def: d.map(u => u.id), terrain });
      return resolve(a, d, terrain, ...args);
    };
    const duel = resolveDuel;
    resolveDuel = (...args) => {
      if (args[2] === 'active') contactTrace.duels.push(args.slice(0, 2));
      return duel(...args);
    };
    const fire = resolveFireAttack;
    resolveFireAttack = (a, d, terrain) => {
      contactTrace.fires.push(terrain);
      return fire(a, d, terrain);
    };
    Math.random = () => 0.99; // Allow selecting a player challenge without AI pre-emption.
  });

  if (fixture.playerAttacks) {
    await page.evaluate(({ col, row }) => {
      const center = hexToPixel(col, row);
      _mapScale = 3;
      _mapTx = 480 - center.x * _mapScale;
      _mapTy = 370 - center.y * _mapScale;
      renderAll();
    }, fixture.layout.origin);
    const flag = id => page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${id}',"]`);
    await flag(fixture.lead).click();
    await flag(fixture.named).click();
  } else {
    // Exercise the normal AI-initiated contact entry, which does not pass a target ID.
    assert.equal(await page.evaluate(id => aiInitiateBattle(G.units.find(u => u.id === id)), fixture.lead), true);
  }
  await page.locator(confirm).waitFor();
  const preview = await page.evaluate(({ terrain, naval }) => {
    const c = _currentBattleConfirm;
    const contact = c.namedBattle || c.fieldContact;
    const asCombatUnit = u => naval ? {
      ...u, _isNavalBattle: true,
      squads: u.squads.map(s => ({ ...s, type: 'light', _navalApt: true, _xiaoyi_atk: undefined })),
    } : u;
    const enemy = c.enemySide.map(asCombatUnit);
    return {
      playerAttacks: c.playerIsAttacker, lead: contact?.attacker.id, target: contact?.target?.id ?? null,
      atk: (c.playerIsAttacker ? c.playerSide : c.enemySide).map(u => u.id),
      def: (c.playerIsAttacker ? c.enemySide : c.playerSide).map(u => u.id),
      title: document.getElementById('bcLocation').textContent,
      fire: !!document.getElementById('bcNavalFireCheck'),
      duel: !!document.getElementById('bcDuelGenList'),
      aiDuel: c._aiPreDuel?.challengerName ?? null,
      odds: contactTrace.preview,
      expectedOdds: [
        c.playerSide.reduce((sum, u) => sum + calcUnitATK(asCombatUnit(u), enemy, terrain), 0),
        enemy.reduce((sum, u) => sum + calcUnitDEF(u, terrain), 0),
      ],
    };
  }, fixture);
  assert.deepEqual(preview.odds, [preview.expectedOdds]);
  assert.deepEqual([preview.playerAttacks, preview.lead, preview.target, preview.atk, preview.def],
    [fixture.playerAttacks, fixture.lead, fixture.named, fixture.atk, fixture.def]);
  assert.equal(preview.title.includes('水战'), fixture.naval);
  assert.equal(preview.duel, !fixture.naval);
  assert.equal(preview.fire, fixture.naval && fixture.playerAttacks);
  assert.equal(preview.aiDuel, null);
  if (preview.duel) await page.locator('.bc-duel-gen-list [id^="duelBtn_"]').nth(1).click();
  if (preview.fire) await page.locator('#bcNavalFireCheck').check();
  const choices = () => page.evaluate(() =>
    ({ challenger: _duelChallenger, fire: !!document.getElementById('bcNavalFireCheck')?.checked }));
  const selected = await choices();
  assert.equal(!!selected.challenger, preview.duel);
  assert.equal(selected.fire, preview.fire);
  const before = await snapshot(page);
  if (saved) {
    await blockedSave(page, saved);
    assert.deepEqual(await choices(), selected);
    assert.deepEqual(await snapshot(page), before);
  }
  const cost = await page.evaluate(() => getFireCost('wei'));
  await page.evaluate(() => { Math.random = () => 0.01; });
  await page.locator(fight).click();
  await page.locator(reportClose).waitFor();
  const after = await snapshot(page);
  const state = await page.evaluate(() => {
    const r = _currentBattleReport;
    return {
      trace: contactTrace,
      report: {
        type: r.type, naval: !!r.isNaval, atkWins: r.atkWins, atkLost: r.atkLost, defLost: r.defLost,
        fire: r.fireResult ?? null, active: r.activeDuel ?? null,
        atk: r._atkUnitIds, def: r._defUnitIds,
      },
      count: _battleReports.length + Number(!!r),
      pending: _pendingBattleConfirms.length + Number(!!_currentBattleConfirm),
    };
  });
  assert.deepEqual(state.trace.resolved, [{ atk: fixture.atk, def: fixture.def, terrain: fixture.terrain }]);
  assert.deepEqual([state.count, state.pending, state.report.type, state.report.naval], [1, 0, 'battle', fixture.naval]);
  assert.deepEqual([state.report.atk, state.report.def], [fixture.atk, fixture.def]);
  assert.equal(state.trace.duels.length, Number(preview.duel));
  assert.equal(state.report.active?.atkName ?? null, selected.challenger);
  assert.deepEqual(state.trace.fires, preview.fire ? ['water'] : []);
  assert.equal(state.report.fire?.success ?? null, preview.fire ? true : null);
  assert.deepEqual(after.res.wei, preview.fire
    ? [before.res.wei[0] - cost.gold, before.res.wei[1] - cost.wood] : before.res.wei);
  assert.equal(after.turn, before.turn);
  assert.ok(after.units.every(u => !u.naval && u.squads.every(s => !s.naval && s.fire === null &&
    s.type === before.units.find(v => v.id === u.id).squads.find(t => t.name === s.name).type)));
  await page.locator(reportClose).click();
  const closed = await snapshot(page);
  assert.ok(closed.units.some(u => u.exp !== after.units.find(v => v.id === u.id).exp));
  return { preview, selected, before, after, ...state, closed };
}

async function run() {
  for (const playerAttacks of [true, false]) for (const naval of [true, false]) {
    const { browser, page, consoleCollector } = await launchGame('r46-contact-resume', context =>
      context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
    try {
      const fixture = await stage(page, playerAttacks, naval);
      const before = await snapshot(page);
      await saveSlot(page, 1);
      const saved = await slotValue(page);
      assert.ok(saved);
      const direct = await play(page, fixture, saved);
      const loaded = await reopenSlot(page, 1);
      assert.deepEqual(await snapshot(loaded), before);
      assert.deepEqual(await play(loaded, fixture), direct);
      consoleCollector.assertClean();
      console.log(JSON.stringify({ fixture, preview: direct.preview, report: direct.report, trace: direct.trace,
        troops: direct.after.units.map(u => [u.id, u.squads.map(s => s.troops)]), res: direct.after.res }));
    } finally {
      await browser.close();
    }
  }
  console.log('PASS r46-contact-resume');
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
