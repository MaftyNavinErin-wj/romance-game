'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

const flag = (page, id) => page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${id}',"]`);
const reportClose = page => page.locator('#battleModal button[onclick="closeBattleModal()"]');

async function clickTerrain(page, { col, row }) {
  const point = await page.evaluate(({ col, row }) => {
    const { x, y } = hexToPixel(col, row);
    const matrix = document.getElementById('mapRoot').getScreenCTM();
    for (let dy = 8; dy >= -8; dy -= 2) {
      for (let dx = -10; dx <= 10; dx += 2) {
        const tile = pixelToHex(x + dx, y + dy);
        if (tile.col !== col || tile.row !== row) continue;
        const p = new DOMPoint(x + dx, y + dy).matrixTransform(matrix);
        const el = document.elementFromPoint(p.x, p.y);
        if (el?.closest('#mapSvg') && !el.closest('.unit-g,.city-g')) return { x: p.x, y: p.y };
      }
    }
    return null;
  }, { col, row });
  assert.ok(point, `No clickable terrain in ${col},${row}`);
  await page.mouse.click(point.x, point.y);
}

async function stage(page, { scenario = '214', contact = 'none', queued = false, roll = 0.01 } = {}) {
  await page.locator('#titleScreen .primary').click();
  await page.locator(`[onclick="onScenarioSelect('${scenario}')"]`).click();
  const faction = scenario === '190' ? 'caocao' : 'wei';
  await page.locator(`[onclick="startAs('${faction}','${scenario}')"]`).click();
  if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();

  return page.evaluate(({ contact, queued, roll }) => {
    const faction = G.playerFac;
    const home = faction === 'caocao' ? 'chenliu' : 'xuchang';
    const key = p => hkey(p.col, p.row);
    const land = p => !!HEX_TERRAIN[key(p)] && !HEX_CITY[key(p)];
    const dist = (a, b) => hexDist(a.col, a.row, b.col, b.row);
    const adjacent = p => hexNeighbors(p.col, p.row).filter(land);
    const center = Object.keys(HEX_TERRAIN).map(hparse).find(p =>
      land(p) && getTerrainAt(p.col, p.row) === 'plain' &&
      dist(p, { col: CITY_MAP[home].q, row: CITY_MAP[home].r }) < 12 &&
      adjacent(p).length === 6);
    const corridor = [center];
    while (corridor.length < 5) {
      const next = adjacent(corridor.at(-1)).find(p => dist(center, p) === corridor.length);
      if (!next) throw new Error('No five-hex corridor');
      corridor.push(next);
    }
    const [origin, first, second, landing, target] = corridor;
    const flankAt = (step, before, after) => adjacent(step).find(p =>
      !corridor.some(hex => key(hex) === key(p)) && dist(p, before) > 1 && dist(p, after) > 1);
    const middleFlank = flankAt(first, origin, landing);
    const landingFlank = adjacent(landing).find(p => !corridor.some(hex => key(hex) === key(p)) && dist(p, second) > 1);
    if (!middleFlank || !landingFlank) throw new Error('No ambush flanks');
    for (const p of corridor) {
      for (const neighbor of adjacent(p)) HEX_TERRAIN[key(neighbor)] = 'impassable';
    }
    for (const p of corridor) {
      HEX_TERRAIN[key(p)] = 'plain';
      HEX_ROAD[key(p)] = true;
    }
    const army = (fac, genName, troops, pos, type, status = 'halt') =>
      Object.assign(createUnit({
        fac, spawnCityId: fac === faction ? home : 'chengdu',
        squads: [{ genName, troops, maxTroops: troops, type, morale: 80 }],
      }), { hq: pos.col, hr: pos.row, status, mobilizingTurns: 0 });
    const marcher = army(faction, '张辽', 6000, origin, 'cavalry');
    const friends = [
      army(faction, '夏侯惇', 1000, first, 'heavy'),
      army(faction, '曹仁', 1000, second, 'heavy'),
    ];
    const enemyFac = G.factions.shu && G.diplo[`${faction}-shu`] ? 'shu' :
      Object.keys(G.factions).find(fac => fac !== 'wei' && G.diplo[`wei-${fac}`] && G.diplo[`${fac}-wei`]);
    let enemy;
    if (contact !== 'none') {
      const ambush = ['mid-ambush', 'landing-ambush', 'neutral-ambush'].includes(contact);
      const pos = contact === 'mid-ambush' ? middleFlank : contact === 'landing-ambush' ? landingFlank :
        contact === 'neutral-ambush' ? landing : target;
      if (ambush && contact !== 'neutral-ambush') HEX_TERRAIN[key(pos)] = 'forest';
      enemy = army(enemyFac, '魏延', 3500, pos, 'archer', ambush ? 'ambush' : 'halt');
      enemy._retreatedThisTurn = true;
      const relation = contact.startsWith('neutral') ? 'neutral' : 'enemy';
      G.diplo[`${faction}-${enemyFac}`].status = G.diplo[`${enemyFac}-${faction}`].status = relation;
      G.factions[enemyFac].res.gold = 0;
    }
    G.units = [marcher, ...friends, ...(enemy ? [enemy] : [])];
    G.logs = [];
    const fullAP = calcUnitAP(marcher);
    marcher._apRemaining = queued ? 0.25 : fullAP;
    const cost = p => getHexMoveCost(p.col, p.row, 'cavalry', false);
    const costs = corridor.slice(1).map(cost);
    if (costs.slice(0, 3).reduce((a, b) => a + b, 0) > fullAP) throw new Error('Route exceeds AP');
    Math.random = () => roll;
    const battlePositions = [];
    const resolve = resolveAmbush;
    resolveAmbush = (ambushers, victims, ...args) => {
      battlePositions.push({ ambusher: ambushers[0].id, victim: victims[0].id,
        pos: [victims[0].hq, victims[0].hr], ap: victims[0]._apRemaining });
      return resolve(ambushers, victims, ...args);
    };
    if (queued) {
      // Isolate the staged armies during normal turn advancement, retaining movement and battle processing.
      runAI = async () => {};
      processReinforcement = () => {};
      G._eventCooldown = Object.fromEntries(EVENT_DEFS.map(event => [event.id, 50]));
    }
    updateFog(G.playerFac);
    const mapCenter = hexToPixel(second.col, second.row);
    _mapScale = 2;
    _mapTx = 480 - mapCenter.x * _mapScale;
    _mapTy = 370 - mapCenter.y * _mapScale;
    renderAll();
    window.marchAudit = { marcher, friends, enemy, battlePositions };
    return { origin, first, second, landing, target, fullAP, costs,
      playerId: marcher.id, friends: friends.map(friend => friend.id), enemyId: enemy?.id, enemyName: enemy?.squads[0].genName };
  }, { contact, queued, roll });
}

async function snapshot(page) {
  return page.evaluate(() => {
    const { marcher, friends, enemy, battlePositions } = window.marchAudit;
    const report = _currentBattleReport;
    const confirm = _currentBattleConfirm;
    return {
      turn: G.turn, pos: [marcher.hq, marcher.hr], ap: marcher._apRemaining, path: marcher.hexPath,
      movePath: marcher.movePath, status: marcher.status, troops: getUnitTroops(marcher),
      friends: friends.map(friend => [friend.hq, friend.hr, getUnitTroops(friend)]),
      occupants: G.units.filter(u => u.hq === marcher.hq && u.hr === marcher.hr).map(u => u.id),
      enemyTroops: enemy ? getUnitTroops(enemy) : null, enemyStatus: enemy?.status,
      battlePositions, queue: _pendingBattleConfirms.length + _battleReports.length,
      report: report && { type: report.type, hit: report.ambushHit, victimLost: report.victimLost,
        ambushLost: report.ambushLost, victimTroops: report.victimTroops },
      confirm: confirm && { attacker: confirm.playerIsAttacker,
        player: confirm.playerSide.map(u => u.id), enemy: confirm.enemySide.map(u => u.id) },
    };
  });
}

async function moveTo(page, id, pos) {
  await flag(page, id).click();
  await clickTerrain(page, pos);
  await page.waitForFunction(({ col, row }) => G._movePreview?.destCol === col && G._movePreview?.destRow === row, pos);
  const preview = await page.evaluate(() => ({
    ...G._movePreview,
    feedback: [...document.querySelectorAll('.notif, #elog')].map(el => el.textContent).join(' '),
  }));
  await clickTerrain(page, pos);
  await page.waitForFunction(() => !_marchAnimating);
  return preview;
}

async function advance(page) {
  await page.locator('#btnTurn').click();
  await page.waitForFunction(() => !document.getElementById('btnTurn').disabled);
}

const coords = p => [p.col, p.row];
const spent = (route, steps) => route.costs.slice(0, steps).reduce((sum, cost) => sum + cost, 0);

async function checkClear(page, scenario, queued = false) {
  const route = await stage(page, { scenario, queued });
  const before = await snapshot(page);
  await moveTo(page, route.playerId, route.landing);
  if (queued) {
    const order = await snapshot(page);
    assert.deepEqual([order.pos, order.ap, order.status, order.path],
      [coords(route.origin), before.ap, 'march', [route.first, route.second, route.landing]]);
    await advance(page);
  }
  const after = await snapshot(page);
  assert.deepEqual([after.pos, after.ap, after.path, after.occupants, after.status, after.troops, after.queue],
    [coords(route.landing), route.fullAP - spent(route, 3), [], [route.playerId], 'halt', before.troops, 0]);
  assert.deepEqual(after.friends, before.friends);
}

async function checkLandingAmbush(page, queued = false) {
  const route = await stage(page, { contact: 'landing-ambush', roll: 0.99, queued });
  const before = await snapshot(page);
  assert.equal(await flag(page, route.enemyId).count(), 0);
  await moveTo(page, route.playerId, route.landing);
  if (queued) await advance(page);
  await reportClose(page).waitFor({ timeout: 15000 });
  const after = await snapshot(page);
  assert.deepEqual([after.pos, after.ap, after.path, after.occupants, after.report?.type, after.report?.hit],
    [coords(route.landing), route.fullAP - spent(route, 3), [], [route.playerId], 'ambush', false]);
  assert.deepEqual(after.battlePositions, [{
    ambusher: route.enemyId, victim: route.playerId, pos: after.pos, ap: after.ap,
  }]);
  assert.deepEqual(after.friends, before.friends);
  assert.equal(after.troops, before.troops - after.report.victimLost);
  await reportClose(page).click();
  assert.equal((await snapshot(page)).report, null);
}

async function checkEnemyContact(page, contact) {
  const route = await stage(page, { contact });
  const before = await snapshot(page);
  await flag(page, route.playerId).click();
  if (contact === 'enemy') {
    await flag(page, route.enemyId).click();
    await page.locator('#bcBtnFight').waitFor({ timeout: 8000 });
  } else {
    await clickTerrain(page, route.target);
    await clickTerrain(page, route.target);
    await page.waitForFunction(() => !_marchAnimating);
  }
  const after = await snapshot(page);
  assert.deepEqual([after.pos, after.ap, after.path, after.occupants, after.status, after.troops],
    [coords(route.landing), route.fullAP - spent(route, 3), [route.target], [route.playerId], 'halt', before.troops]);
  assert.deepEqual(after.friends, before.friends);
  if (contact === 'enemy') {
    assert.equal(after.confirm?.attacker, true);
    assert.ok(after.confirm.player.includes(route.playerId));
    assert.deepEqual(after.confirm.enemy, [route.enemyId]);
  } else {
    assert.equal(after.confirm, null);
    assert.equal(after.report, null);
  }
}

async function checkInvalidOrder(page) {
  const route = await stage(page, { queued: true });
  await moveTo(page, route.playerId, route.landing);
  const order = await snapshot(page);
  assert.deepEqual(order.path, [route.first, route.second, route.landing]);
  await page.evaluate(({ col, row }) => { HEX_TERRAIN[hkey(col, row)] = 'impassable'; }, route.target);
  await flag(page, route.playerId).click();
  await clickTerrain(page, route.target);
  assert.deepEqual(await snapshot(page), order);
  assert.equal(await page.evaluate(() => G._movePreview), null);
  await advance(page);
  const settled = await snapshot(page);
  assert.deepEqual([settled.pos, settled.ap, settled.path, settled.occupants, settled.troops, settled.queue],
    [coords(route.landing), route.fullAP - spent(route, 3), [], [route.playerId], order.troops, 0]);
}

async function run(launch = launchGame, only) {
  const cases = {
    'instant-214': page => checkClear(page, '214'),
    'queued-214': page => checkClear(page, '214', true),
    'instant-190': page => checkClear(page, '190'),
    'queued-190': page => checkClear(page, '190', true),
    'landing-ambush': checkLandingAmbush,
    'queued-landing-ambush': page => checkLandingAmbush(page, true),
    'invalid-order': checkInvalidOrder,
    'enemy-contact': page => checkEnemyContact(page, 'enemy'),
    'neutral-block': page => checkEnemyContact(page, 'neutral'),
  };
  assert.ok(!only || cases[only], `Unknown case: ${only}`);
  for (const [name, check] of Object.entries(cases)) {
    if (only && only !== name) continue;
    const { browser, page, consoleCollector } = await launch('r40-march-contact');
    try {
      await check(page);
      assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
      console.log('PASS', name);
    } finally {
      await browser.close();
    }
  }
}

module.exports = { run, stage, snapshot, moveTo, advance, reportClose, flag, coords, spent };
if (require.main === module) run(launchGame, process.argv[2]).catch(error => { console.error(error); process.exitCode = 1; });
