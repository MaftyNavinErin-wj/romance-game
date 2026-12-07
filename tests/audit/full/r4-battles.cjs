'use strict';

const assert = require('node:assert/strict');
const { launchGame, reopenSlot, saveSlot } = require('../../visual_common');

const confirm = '#battleConfirmModal';
const report = '#battleModal';
const fire = '#bcFireCheck';

async function setup(page, kind) {
  const faction = kind === 'camp-luxun' ? 'wu' : 'wei';
  await page.locator('#titleScreen .primary').click();
  await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
  await page.locator(`[onclick="startAs('${faction}','214')"]`).click();
  if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();

  return page.evaluate(kind => {
    const isNaval = kind === 'naval';
    const siege = kind === 'siege';
    const ambush = kind.startsWith('ambush');
    const eligible = ({ col, row }) => !HEX_CITY[hkey(col, row)] &&
      (isNaval ? isWaterHex(col, row) && getHexMoveCost(col, row, 'heavy', true) < 999 : getTerrainAt(col, row) === 'forest');
    const city = CITY_MAP.shangyong;
    const positions = siege
      ? [hexNeighbors(city.q, city.r).find(p => !isWaterHex(p.col, p.row)), { col: city.q, row: city.r }]
      : Object.keys(HEX_TERRAIN).map(hparse).filter(eligible).map(p =>
        [p, hexNeighbors(p.col, p.row).find(eligible)]).find(([, neighbor]) => neighbor);
    const [home, target] = positions;
    const spawn = (fac, genName, p, troops, type) => Object.assign(createUnit({
      fac,
      spawnCityId: fac === 'wu' ? 'jianye' : fac === 'wei' ? 'liangzhou' : 'chengdu',
      squads: [{ genName, troops, maxTroops: troops, morale: 80, type }],
    }), { hq: p.col, hr: p.row, status: 'halt', mobilizingTurns: 0, _apRemaining: 10 });
    const player = spawn(G.playerFac, kind === 'camp-luxun' ? '陆逊' : '张辽', home, 6000, 'heavy');
    const enemy = siege ? null : spawn('shu', kind === 'field' ? '魏延' : '马谡', target, 3500, 'archer');
    // Check the battle branch after the defender already spent its withdrawal for this turn.
    if (isNaval || kind === 'field') enemy._retreatedThisTurn = true;
    if (kind.startsWith('camp')) enemy.status = 'camp';
    G.units = siege ? [player] : [player, enemy];
    if (siege) G.cities.shangyong.garrison = 50;
    G.diplo[G.playerFac + '-shu'].status = G.diplo['shu-' + G.playerFac].status = 'enemy';
    updateFog(G.playerFac);
    const center = hexToPixel(home.col, home.row);
    // Start with the test armies centered and sufficiently separated to click their flags.
    _mapScale = 3;
    _mapTx = 480 - center.x * _mapScale;
    _mapTy = 370 - center.y * _mapScale;
    renderAll();

    // Watch the SVG layer while real animation frames play and retain the two armies
    // even if the resolver removes one from G.units.
    window.battleAudit = { player, enemy, positions, layers: [] };
    new MutationObserver(records => {
      for (const entry of records) {
        for (const node of entry.addedNodes) {
          if (node instanceof SVGElement && /(?:-anim-layer|duel-prelude-layer)$/.test(node.getAttribute('class') || '')) {
            window.battleAudit.layers.push(node.getAttribute('class'));
          }
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
    return { playerId: player.id, enemyId: enemy?.id };
  }, kind);
}

function snapshot(page) {
  return page.evaluate(() => {
    const { player, enemy } = window.battleAudit;
    const { gold, wood } = G.factions.wei.res;
    const current = _currentBattleReport;
    return {
      gold, wood,
      cost: getFireCost('wei'),
      troops: [getUnitTroops(player), enemy ? getUnitTroops(enemy) : G.cities.shangyong.garrison],
      cityOwner: enemy ? null : G.cities.shangyong.fac,
      siegeAftermath: [...(G._pendingSiegeAftermath ?? [])],
      statuses: [player.status, enemy?.status ?? null],
      types: [player.squads[0]?.type, enemy?.squads[0]?.type],
      navalTemporary: [player, enemy].filter(Boolean).some(u => u._isNavalBattle ||
        u.squads.some(sq => sq._navalApt)),
      campTemporary: !!enemy?.squads.some(sq => sq._campAssaultBonus),
      fireDebuffs: [player, enemy].filter(Boolean).flatMap(u => u.squads.map(sq => sq._fireDebuff ?? null)),
      turn: G.turn,
      pending: _pendingBattleConfirms.length,
      queued: _battleReports.length,
      report: current && {
        atkLost: current.atkLost ?? current.ambushLost, defLost: current.defLost ?? current.victimLost,
        isNaval: !!current.isNaval, mode: current.mode, ambushHit: current.ambushHit,
        fire: current.fireResult?.success ?? null,
      },
      layers: [...window.battleAudit.layers],
    };
  });
}

async function checkNavalRematch(page, unit, playerId, enemyId) {
  await page.evaluate(() => {
    const { player, enemy, positions } = window.battleAudit;
    // Restore contact for a controlled rematch, retaining actual losses, morale and experience.
    [player, enemy].forEach((army, index) => {
      const { col, row } = positions[index];
      Object.assign(army, { hq: col, hr: row, status: 'halt' });
    });
    updateFog('wei');
    renderAll();

    window.battleAudit.rematchAttack = [];
    const original = calcUnitATK;
    calcUnitATK = (army, enemies, terrain) => {
      const actual = original(army, enemies, terrain);
      if (army === enemy && army._isNavalBattle && terrain === 'water') {
        const clean = {
          ...army,
          squads: army.squads.map(squad => {
            const copy = { ...squad };
            delete copy._fireDebuff;
            return copy;
          }),
        };
        window.battleAudit.rematchAttack.push({ actual, clean: original(clean, enemies, terrain) });
      }
      return actual;
    };
  });
  await unit(playerId).click();
  await unit(enemyId).click();
  const fireCheckbox = page.locator('#bcNavalFireCheck');
  await fireCheckbox.waitFor();
  assert.equal(await fireCheckbox.isChecked(), false);
  const before = await snapshot(page);
  await page.locator('#bcBtnFight').click();
  const close = page.locator(`${report} button[onclick="closeBattleModal()"]`);
  await close.waitFor({ timeout: 25000 });
  const values = await page.evaluate(() => window.battleAudit.rematchAttack);
  assert.ok(values.some(({ clean }) => clean > 0));
  assert.ok(values.every(({ actual, clean }) => actual === clean),
    'Water combat used the fire penalty from the prior battle');
  const after = await snapshot(page);
  assert.equal(after.report.isNaval, true);
  assert.equal(after.report.fire, null);
  assert.deepEqual([after.gold, after.wood], [before.gold, before.wood]);
  await close.click();
}

async function run(page, { kind, choice, label, layer, burn = false, roll }) {
  const { playerId, enemyId } = await setup(page, kind);
  const unit = id => page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${id}',"]`);
  await unit(playerId).click();
  if (kind.startsWith('ambush')) {
    await page.locator(`button[onclick="setAmbush('${playerId}')"]`).click();
    assert.equal((await snapshot(page)).statuses[0], 'ambush');
    await page.locator('#btnTurn').click();
    await page.waitForFunction(() => !document.getElementById('btnTurn').disabled);
    const event = page.locator('#eventModal');
    while (await page.evaluate(() => !!G._pendingEvent || G._eventQueue?.length > 0)) {
      await event.locator('[onclick^="resolveEventChoice("]:not([disabled])').first().click();
    }
  } else if (kind === 'siege') {
    // The city is a rendered map target, while the scenario initial state puts
    // the army on an adjacent hex so arrival and assault both remain playable.
    const position = await page.evaluate(() => {
      const { q, r } = CITY_MAP.shangyong;
      const { x, y } = hexToPixel(q, r);
      const point = new DOMPoint(x, y).matrixTransform(document.getElementById('mapRoot').getScreenCTM());
      return { x: point.x, y: point.y };
    });
    await page.mouse.click(position.x, position.y);
  } else {
    await unit(enemyId).click();
  }

  if (kind === 'siege') {
    await page.locator('#siegeArrivalModal').waitFor();
  } else {
    await page.locator(confirm).waitFor();
  }
  const before = await snapshot(page);
  let staleSiegeChoice;
  if (kind === 'siege') {
    const assault = page.locator('#siegeArrivalModal button').first();
    staleSiegeChoice = await assault.elementHandle();
    await assault.click();
  } else {
    if (burn) await page.locator(kind === 'naval' ? '#bcNavalFireCheck' : fire).check();
    if (kind === 'naval') assert.equal(await page.locator('#duelBtn_none').count(), 0);
    if (kind === 'field') await page.locator('#duelBtn_张辽').click();
    if (roll !== undefined) await page.evaluate(roll => { Math.random = () => roll; }, roll);
    await page.locator(choice).click();
  }

  if (!layer) {
    await page.locator(confirm).waitFor({ state: 'hidden' });
    const after = await snapshot(page);
    assert.equal(after.statuses[0], 'halt');
    assert.deepEqual(after.troops, before.troops);
    assert.deepEqual([after.gold, after.wood], [before.gold, before.wood]);
    assert.equal(after.queued, 0);
    assert.equal(after.report, null);
    assert.deepEqual(after.layers, []);
    console.log(JSON.stringify({ kind, after }));
    return;
  }

  const close = page.locator(`${report} button[onclick="closeBattleModal()"]`);
  await close.waitFor({ timeout: 25000 });
  assert.match(await page.locator(report).innerText(), label);
  const after = await snapshot(page);
  assert.ok(after.layers.includes(layer), `Missing animation layer ${layer}`);
  assert.equal(await page.locator(`.${layer}`).count(), 0);
  if (kind === 'field') assert.ok(after.layers.includes('duel-prelude-layer'));
  assert.equal(after.pending, 0);
  assert.equal(after.queued, 0);
  assert.equal(after.navalTemporary, false);
  assert.equal(after.campTemporary, false);
  assert.deepEqual(after.types, before.types);
  assert.equal(after.turn, before.turn);
  assert.equal(before.gold - after.gold, burn ? before.cost.gold : 0);
  assert.equal(before.wood - after.wood, burn ? before.cost.wood : 0);
  assert.ok(after.troops.every((troops, i) => Number.isInteger(troops) && troops >= 0 && troops <= before.troops[i]));
  assert.ok(after.report);
  assert.equal(after.report.isNaval, kind === 'naval');
  assert.ok(after.report.atkLost >= 0 && after.report.atkLost <= before.troops[0]);
  assert.ok(after.report.defLost >= 0 && after.report.defLost <= before.troops[1]);
  if (burn) assert.equal(after.report.fire, true);
  if (kind === 'camp-raid') assert.equal(after.report.mode, 'raid');
  if (kind === 'camp-assault') assert.equal(after.report.mode, 'assault');
  if (kind === 'ambush-fire') assert.equal(after.report.ambushHit, true);
  await close.click();
  await page.locator(report).waitFor({ state: 'hidden' });
  const closed = await snapshot(page);
  assert.equal(closed.report, null);
  assert.equal(closed.queued, 0);
  assert.deepEqual(closed.troops, after.troops);
  assert.deepEqual([closed.gold, closed.wood], [after.gold, after.wood]);
  if (staleSiegeChoice) {
    assert.equal(after.cityOwner, 'wei');
    assert.equal(closed.statuses[0], 'garrison');
    assert.deepEqual(closed.siegeAftermath, ['shangyong']);
    await staleSiegeChoice.evaluate(button => button.click());
    assert.deepEqual(await snapshot(page), closed);
    await page.locator('#genericModal button[onclick^="_onSiegeAftermath"]').first().click();
    assert.deepEqual((await snapshot(page)).siegeAftermath, []);
  }
  if (kind === 'naval') {
    await saveSlot(page, 1);
    await checkNavalRematch(page, unit, playerId, enemyId);
    const stored = await page.evaluate(async id => {
      const key = SAVE_KEY_PREFIX + 1;
      const slot = JSON.parse((await _store.get(key)).value);
      const squad = slot.units.find(u => u.id === id).squads[0];
      squad._fireDebuff = 0.87; // Historical residue produced by a successful spring naval fire attack.
      await _store.set(key, JSON.stringify(slot));
      return { troops: squad.troops, morale: squad.morale, type: squad.type };
    }, enemyId);
    const reopened = await reopenSlot(page, 1);
    const restored = await reopened.evaluate(id => {
      const { troops, morale, type, _fireDebuff } = G.units.find(u => u.id === id).squads[0];
      return { troops, morale, type, debuff: _fireDebuff ?? null };
    }, enemyId);
    assert.deepEqual(restored, { ...stored, debuff: null });
  }
  assert.ok(closed.fireDebuffs.every(value => value === null), 'Fire attack combat penalty survived report closure');
  console.log(JSON.stringify({ kind, before, after }));
}

async function main(launch = launchGame, only) {
  const cases = [
    { kind: 'field', choice: '#bcBtnFight', layer: 'battle-anim-layer', label: /野战/, roll: 0.01 },
    { kind: 'naval', choice: '#bcBtnFight', layer: 'naval-anim-layer', label: /水战/, burn: true, roll: 0.01 },
    { kind: 'camp-assault', choice: '#bcBtnFight', layer: 'camp-anim-layer', label: /营寨战|强攻/, burn: true },
    { kind: 'camp-raid', choice: '#bcBtnRetreat', layer: 'camp-anim-layer', label: /劫营|夜袭/, roll: 0.01 },
    { kind: 'ambush-fire', choice: '#bcBtnFight', layer: 'ambush-anim-layer', label: /伏击/, burn: true, roll: 0.01 },
    { kind: 'ambush-abort', choice: '#bcBtnRetreat', roll: 0.99 },
    { kind: 'siege', layer: 'siege-anim-layer', label: /攻城/ },
  ];
  const failures = [];
  for (const test of cases) {
    if (only && test.kind !== only) continue;
    const { browser, page, consoleCollector } = await launch('r4-battles');
    try {
      await run(page, test);
      const errors = consoleCollector.issues.filter(message =>
        message !== '[console.error] Failed to load resource: net::ERR_NAME_NOT_RESOLVED');
      assert.deepEqual(errors, []);
    } catch (error) {
      console.error(JSON.stringify(await snapshot(page).catch(() => null)));
      console.error(consoleCollector.issues.join('\n'));
      failures.push(new Error(test.kind, { cause: error }));
    } finally {
      await browser.close();
    }
  }
  if (failures.length) throw new AggregateError(failures, 'Battle audit failed');
}

module.exports = { run: main, setup };

if (require.main === module) {
  main(launchGame, process.argv[2]).catch(error => { console.error(error); process.exitCode = 1; });
}
