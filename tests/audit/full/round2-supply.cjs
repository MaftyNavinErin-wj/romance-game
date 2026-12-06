'use strict';

const assert = require('node:assert/strict');
const { launchGame, saveSlot, reopenSlot } = require('../../visual_common');

async function start(page) {
  await page.locator('#titleScreen .primary').click();
  await page.locator("[onclick=\"onScenarioSelect('214')\"]:visible").click();
  await page.locator("[onclick=\"startAs('wei','214')\"]:visible").click();
  if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
}

async function fixture(page, mode) {
  await page.evaluate(mode => {
    if (!isHostile('wei', 'shu')) {
      // Start from an already active war.
      for (const key of ['wei-shu', 'shu-wei']) {
        Object.assign(G.diplo[key], { status: 'enemy', _warDeclaredTurn: 0 });
      }
    }
    const territory = _buildTerritoryMap();
    const land = Object.keys(territory).filter(key => !HEX_CITY[key]).map(key => {
      const [col, row] = key.split(',').map(Number);
      return { key, col, row };
    }).filter(({ col, row }) => !isWaterHex(col, row) && getHexMoveCost(col, row, 'light', false) < 10);
    const makeUnit = (fac, genName, troops) => createUnit({
      fac, spawnCityId: fac === 'wei' ? 'liangzhou' : 'chengdu',
      squads: [{ genName, type: 'light', troops, maxTroops: troops, morale: 80 }],
    });
    const watcher = makeUnit('wei', '荀攸', 3000);
    const target = makeUnit('shu', '赵云', mode === 'battle' ? 80 : 1000);
    const attacker = makeUnit('wei', '许褚', 9500);
    attacker.level = 15;
    G.units = mode.startsWith('rations') ? [watcher] : [watcher, target];
    const place = (unit, { col, row }) => Object.assign(unit, {
      hq: col, hr: row, status: 'halt', movePath: [], hexPath: [],
    });
    const isCovered = (unit, spot) => {
      place(unit, spot);
      return isUnitSupplied(unit);
    };
    const home = land.find(spot => territory[spot.key].fac === 'wei' && isCovered(watcher, spot));
    let watchSpot;
    let targetSpot;
    if (mode.startsWith('rations')) {
      watchSpot = land.find(spot => territory[spot.key].fac === 'shu' && !isCovered(watcher, spot));
    } else {
      for (const candidate of land.filter(spot => territory[spot.key].fac === 'wei')) {
        if (isCovered(target, candidate)) continue;
        watchSpot = land.find(spot => territory[spot.key].fac === 'shu' &&
          hexDist(candidate.col, candidate.row, spot.col, spot.row) >= 3 &&
          hexDist(candidate.col, candidate.row, spot.col, spot.row) <= 6);
        if (watchSpot) {
          targetSpot = candidate;
          break;
        }
      }
      if (!targetSpot) throw new Error('缺少相距3至6格的断粮敌军和扼守点');
      place(target, targetSpot);
      target._aiRole = 'attack';
      target._noSupplyTurns = mode === 'battle' ? 1 : 6;
      G.fog.wei[targetSpot.key] = FOG_VISIBLE;
    }
    if (!home || !watchSpot) throw new Error('补给对照缺少地图位置');
    place(watcher, watchSpot);
    watcher._noSupplyTurns = mode.startsWith('rations') ? 3 : 0;
    // Isolate the test from unrelated strategic orders and seasonal event cards.
    runAI = async () => {};
    const id = mode.startsWith('rations') ? 'supply_crisis' : 'enemy_starving';
    G._eventCooldown = Object.fromEntries(EVENT_DEFS.filter(def => def.id !== id).map(def => [def.id, 50]));
    G._eventCatCooldown = {};
    const originalRandom = Math.random;
    Math.random = () => 0;
    try {
      rollEventsV2();
    } finally {
      Math.random = originalRandom;
    }
    const exp = [];
    const supply = [];
    const logs = [];
    const gameLog = log;
    log = (message, type) => {
      if (/扼守卡位奏效|饿殍溃散|逃散/.test(message)) logs.push(message);
      return gameLog(message, type);
    };
    const addExp = addUnitExp;
    addUnitExp = (unit, amount) => {
      if (unit === watcher) exp.push(amount);
      return addExp(unit, amount);
    };
    const applySupply = applyUnitSupplyStatus;
    applyUnitSupplyStatus = (unit, supplied) => {
      const phase = unit === target ? 'target' : unit === watcher ? 'watcher' : null;
      const before = getUnitTroops(unit);
      applySupply(unit, supplied);
      if (phase) supply.push({ phase, supplied, before, after: getUnitTroops(unit), turns: unit._noSupplyTurns });
    };
    window.supplyScan = { watcher, target, attacker, home, watchSpot, targetSpot, place, exp, supply, logs };
  }, mode);
}

async function showRationsEvent(page) {
  await page.evaluate(() => {
    delete G._eventCooldown.supply_crisis;
    delete G._eventCatCooldown.intel;
    rollEventsV2();
  });
  await page.locator('#eventModal').waitFor({ state: 'visible' });
}

async function choose(page, mode) {
  const isRations = mode.startsWith('rations');
  const index = mode === 'rations-control' ? 1 : 0;
  assert.equal(await page.evaluate(() => G._pendingEvent?.def.id),
    isRations ? 'supply_crisis' : 'enemy_starving');
  await page.locator(`#eventModalBody [onclick="resolveEventChoice(${index})"]`).click();
  await page.locator('#eventModal').waitFor({ state: 'hidden' });
}

function read(page) {
  return page.evaluate(() => {
    const { watcher, target, supply, exp, logs } = window.supplyScan;
    return {
      turn: G.turn, watcher: { troops: getUnitTroops(watcher), status: watcher.status, exp: watcher.exp,
        level: watcher.level, watch: watcher._starvWatch ?? null,
        turns: watcher._noSupplyTurns, rations: watcher._extraRations ?? 0 },
      target: { present: G.units.includes(target), troops: getUnitTroops(target) },
      supply: [...supply], grants: [...exp], logs: [...logs],
    };
  });
}

async function advance(page) {
  const turn = await page.evaluate(() => G.turn);
  await page.locator('#btnTurn').click();
  await page.waitForFunction(turn => G.turn === turn + 1 && !document.getElementById('btnTurn').disabled, turn);
}

async function destroyInBattle(page) {
  const order = await page.evaluate(() => {
    const { attacker, target, place } = window.supplyScan;
    const approach = hexNeighbors(target.hq, target.hr)
      .find(({ col, row }) => !HEX_CITY[hkey(col, row)] && !isWaterHex(col, row) &&
        getHexMoveCost(col, row, 'light', false) < 3);
    if (!approach) throw new Error('缺少接战格');
    place(attacker, approach);
    G.units.push(attacker);
    return issueUnitMove(attacker, target.hq, target.hr, null, true);
  });
  assert.equal(order, true);
  await page.locator('#bcBtnFight:visible').click();
  await page.locator('#battleModal').waitFor({ state: 'visible' });
  const battle = await read(page);
  assert.deepEqual(battle.target, { present: false, troops: 0 });
  await page.locator('#battleModal [onclick="closeBattleModal()"]').click();
  const release = page.locator('#prisonerModal').getByRole('button', { name: /释放/ });
  if (await page.evaluate(() => !!G._pendingPrisoners?.length)) await release.click();
  return battle;
}

async function verifyStarvationBoundary(page, mode) {
  const initial = await page.evaluate(mode => {
    const { watcher, target } = window.supplyScan;
    if (mode === 'desertion') {
      target._noSupplyTurns = 3;
      target.squads[0].troops = 1;
    } else if (mode === 'already-zero') {
      target.squads[0].troops = 0;
    } else if (mode === 'expired') {
      target._noSupplyTurns = 3;
    } else {
      target._noSupplyTurns = 4;
      const second = createUnit({
        fac: 'wei', spawnCityId: 'liangzhou',
        squads: [{ genName: '许褚', type: 'light', troops: 3000, maxTroops: 3000, morale: 80 }],
      });
      second.status = 'camp';
      second._starvWatch = { ...watcher._starvWatch };
      G.units.push(second);
    }
    const watcherIds = G.units.filter(unit => unit._starvWatch).map(unit => unit.id);
    return { targetId: target.id, watcherIds, deadline: watcher._starvWatch.expireTurn };
  }, mode);
  if (mode === 'deadline-save-multiple') {
    await saveSlot(page, 1);
    page = await reopenSlot(page, 1);
    await page.evaluate(() => { runAI = async () => {}; });
  }
  assert.equal(initial.watcherIds.length, mode === 'deadline-save-multiple' ? 2 : 1);
  await page.evaluate(({ watcherIds }) => {
    window.boundaryGrants = [];
    const grant = addUnitExp;
    addUnitExp = (unit, amount) => {
      if (watcherIds.includes(unit.id)) window.boundaryGrants.push({ id: unit.id, amount });
      return grant(unit, amount);
    };
  }, initial);
  const turns = mode === 'deadline-save-multiple' ? 3 : mode === 'expired' ? 4 : 1;
  for (let turn = 0; turn < turns; turn++) {
    await advance(page);
    if (mode === 'expired' && turn === turns - 2) {
      const atDeadline = await page.evaluate(({ targetId, watcherIds }) => ({
        alive: G.units.some(unit => unit.id === targetId && getUnitTroops(unit) > 0),
        watches: G.units.filter(unit => watcherIds.includes(unit.id) && unit._starvWatch).length,
      }), initial);
      assert.deepEqual(atDeadline, { alive: true, watches: 1 });
    }
  }
  const after = await page.evaluate(({ targetId, watcherIds }) => ({
    turn: G.turn,
    targetAlive: G.units.some(unit => unit.id === targetId && getUnitTroops(unit) > 0),
    watches: watcherIds.map(id => G.units.find(unit => unit.id === id)._starvWatch ?? null),
    grants: window.boundaryGrants,
  }), initial);
  assert.equal(after.targetAlive, false);
  assert.deepEqual(after.watches, initial.watcherIds.map(() => null));
  const shouldGrant = mode === 'deadline-save-multiple' || mode === 'desertion';
  assert.deepEqual(after.grants, shouldGrant ? initial.watcherIds.map(id => ({ id, amount: 200 })) : []);
  if (mode === 'deadline-save-multiple') assert.equal(after.turn, initial.deadline);
  if (mode === 'expired') assert.equal(after.turn, initial.deadline + 1);
  console.log(JSON.stringify({ mode, initial, after }));
}

async function run(mode) {
  const { browser, page: initialPage } = await launchGame('../../audit/full');
  let page = initialPage;
  page.setDefaultTimeout(12000);
  try {
    await start(page);
    await fixture(page, mode);
    await choose(page, mode);
    const before = await read(page);
    if (mode.startsWith('rations')) {
      assert.equal(before.watcher.rations, mode === 'rations-control' ? 0 : 2);
      await advance(page);
      const first = await read(page);
      assert.deepEqual(first.supply.at(-1), { phase: 'watcher', supplied: false, before: 3000,
        after: mode === 'rations-control' ? 2700 : 3000, turns: 4 });
      await page.locator('#ov-btn-supply').click();
      const overlayText = await page.locator('#ovRoot').textContent();
      await page.locator('#ov-btn-supply').click();
      const watcherId = await page.evaluate(() => window.supplyScan.watcher.id);
      const flag = page.locator(`.unit-g[onmouseenter="showUnitTip(event,'${watcherId}')"]`);
      await flag.dispatchEvent('mouseenter', { clientX: 200, clientY: 200 });
      const tip = await page.locator('#_tip').innerText();
      await flag.dispatchEvent('mouseleave');
      const expected = mode === 'rations-control' ? ['断粮1旬', '断粮第1旬'] : ['存粮1旬', '存粮1旬'];
      assert.deepEqual([overlayText.includes(expected[0]), tip.includes(expected[1])], [true, true],
        JSON.stringify({ expected, overlayText, tip }));
      if (mode === 'rations-control') {
        console.log(JSON.stringify({ mode, before, first }));
        return;
      }
      await showRationsEvent(page);
      assert.match(await page.locator('#eventModalBody').innerText(), /再选不会延长/);
      await choose(page, mode);
      assert.equal((await read(page)).watcher.rations, 2);

      const spots = await page.evaluate(legacy => {
        const { watcher, home, watchSpot } = window.supplyScan;
        if (legacy) {
          watcher._extraRations = 8;
          const supplied = structuredClone(watcher);
          Object.assign(supplied, { id: 'u9999', hq: home.col, hr: home.row, _noSupplyTurns: 0 });
          G.units.push(supplied);
        }
        return { home, watchSpot };
      }, mode === 'rations-legacy');
      await saveSlot(page, 1);
      page = await reopenSlot(page, 1);
      await page.evaluate(() => { runAI = async () => {}; });
      const state = () => page.evaluate(() => {
        const watcher = G.units[0];
        return { turns: watcher._noSupplyTurns, rations: watcher._extraRations ?? 0, troops: getUnitTroops(watcher) };
      });
      const placeWatcher = spot => page.evaluate(({ col, row }) => {
        Object.assign(G.units[0], { hq: col, hr: row });
      }, spot);

      const loaded = await state();
      assert.deepEqual(loaded, { turns: 4, rations: 2, troops: 3000 });
      if (mode === 'rations-legacy') {
        assert.equal(await page.evaluate(() => G.units.find(unit => unit.id === 'u9999')._extraRations), undefined);
      }
      await advance(page);
      assert.deepEqual(await state(), { turns: 5, rations: 2, troops: 3000 });
      await advance(page);
      const firstPenalty = await state();
      assert.deepEqual(firstPenalty, { turns: 6, rations: 2, troops: 2700 });

      await placeWatcher(spots.home);
      await advance(page);
      const resupplied = await state();
      assert.equal(resupplied.turns, 0);
      assert.equal(resupplied.rations, 0);
      await page.evaluate(() => { G._eventCooldown.supply_crisis = 50; });
      await placeWatcher(spots.watchSpot);
      for (let turn = 0; turn < 4; turn++) await advance(page);
      const secondCut = await state();
      assert.deepEqual(secondCut, { turns: 4, rations: 0, troops: resupplied.troops - 300 });
      await showRationsEvent(page);
      assert.match(await page.locator('#eventModalBody').innerText(), /恢复供给后清除/);
      await choose(page, mode);
      await advance(page);
      const secondGrant = await state();
      assert.deepEqual(secondGrant, { turns: 5, rations: 2, troops: secondCut.troops });
      console.log(JSON.stringify({ mode, first: first.watcher, loaded, firstPenalty, resupplied, secondCut, secondGrant }));
      return;
    }
    const { watch } = before.watcher;
    assert.equal(before.watcher.status, 'camp');
    assert.equal(watch.startTurn, before.turn);
    assert.equal(watch.expireTurn, before.turn + 3);
    if (['deadline-save-multiple', 'expired', 'already-zero', 'desertion'].includes(mode)) {
      await verifyStarvationBoundary(page, mode);
      return;
    }
    const battle = mode === 'battle' ? await destroyInBattle(page) : null;
    await advance(page);
    const after = await read(page);
    console.log(JSON.stringify({ mode, before, battle, after }));
    assert.deepEqual(after.target, { present: false, troops: 0 });
    assert.equal(after.watcher.watch, null);
    if (mode === 'starvation') {
      assert.ok(after.supply.some(row => row.phase === 'target' && !row.supplied &&
        row.turns === 7 && row.before === 1000 && row.after === 0));
    } else {
      assert.deepEqual(battle.grants, []);
      assert.ok(!after.supply.some(row => row.phase === 'target'));
    }
    assert.deepEqual(after.grants, mode === 'starvation' ? [200] : [],
      '只有该目标因断粮溃散才应向扼守部队发放200经验');
  } finally {
    await browser.close();
  }
}

async function main() {
  for (const mode of process.argv.length > 2 ? process.argv.slice(2)
    : ['starvation', 'battle', 'rations-control', 'rations', 'rations-legacy',
      'deadline-save-multiple', 'expired', 'already-zero', 'desertion']) {
    try {
      await run(mode);
      console.log(`PASS ${mode}`);
    } catch (error) {
      console.error(`FAIL ${mode}`, error);
      process.exitCode = 1;
    }
  }
}

main();
