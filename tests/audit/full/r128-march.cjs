'use strict';

const assert = require('node:assert/strict');
const { stage, snapshot, advance, coords, spent, flag } = require('./r40-march-contact.cjs');
const coastal = require('./r42-siege-coastal.cjs');

async function order(page, destination, { immediate = false, attack = false } = {}) {
  assert.equal(await page.evaluate(({ destination, immediate, attack }) => {
    const { marcher, enemy } = marchAudit;
    if (immediate) marcher._apRemaining = calcUnitAP(marcher);
    return issueUnitMove(marcher, destination.col, destination.row, null, attack, attack ? enemy.id : null);
  }, { destination, immediate, attack }), true);
  await page.waitForFunction(() => !_marchAnimating);
}

function assertMarch(state, point, ap, status, path, playerId) {
  assert.deepEqual([state.pos, state.ap, state.status, state.path, state.occupants],
    [coords(point), ap, status, path, [playerId]]);
  assert.deepEqual([state.queue, state.report, state.confirm], [0, null, null]);
}

async function vacateFriends(page) {
  await page.evaluate(() => {
    const { q, r } = CITY_MAP.xuchang;
    for (const friend of marchAudit.friends) Object.assign(friend, { hq: q, hr: r, status: 'garrison' });
  });
}

async function roundTrip(page) {
  await page.evaluate(() => {
    const { marcher, friends, enemy, battlePositions } = marchAudit;
    _deserializeG(_serializeG());
    const find = id => G.units.find(unit => unit.id === id);
    window.marchAudit = { marcher: find(marcher.id), friends: friends.map(friend => find(friend.id)),
      enemy: find(enemy?.id), battlePositions };
  });
}

async function checkCorridor(page, mode) {
  const route = await stage(page, { queued: true });
  const { origin, first, second, landing, playerId, fullAP } = route;
  const path = [first, second, landing];
  const costs = await page.evaluate(points => {
    for (const p of points) {
      HEX_TERRAIN[hkey(p.col, p.row)] = 'mountain';
      delete HEX_ROAD[hkey(p.col, p.row)];
    }
    const friend = marchAudit.friends[0];
    return [{ col: friend.hq, row: friend.hr }, ...points].map(p => getHexMoveCost(p.col, p.row, 'cavalry', false));
  }, [second, landing]);
  assert.equal(costs.reduce((sum, cost) => sum + cost, 0), 6.5);
  await order(page, landing, { immediate: mode === 'immediate' });
  for (let repeat = 0; repeat < 2; repeat++) {
    if (repeat || mode !== 'immediate') await advance(page);
    const state = await snapshot(page);
    assertMarch(state, origin, fullAP, 'march', path, playerId);
    assert.deepEqual(state.friends.map(friend => friend.slice(0, 2)), [coords(first), coords(second)]);
  }

  if (mode === 'load') await roundTrip(page);
  if (mode === 'cancel') {
    await flag(page, playerId).click();
    await page.locator(`button[onclick="cancelUnitMove('${playerId}')"]`).click();
    assertMarch(await snapshot(page), origin, fullAP, 'halt', [], playerId);
  }
  await vacateFriends(page);
  await advance(page);
  if (mode === 'cancel') {
    assertMarch(await snapshot(page), origin, fullAP, 'halt', [], playerId);
  } else {
    assertMarch(await snapshot(page), second, fullAP - costs[0] - costs[1], 'march', [landing], playerId);
    await advance(page);
    assertMarch(await snapshot(page), landing, fullAP - costs[2], 'halt', [], playerId);
  }
}

async function checkOccupiedDestination(page, immediate) {
  const route = await stage(page, { queued: true });
  const { second, landing, fullAP, costs, playerId } = route;
  await vacateFriends(page);
  const blockerId = await page.evaluate(({ col, row }) => {
    const blocker = marchAudit.friends[0];
    Object.assign(blocker, { hq: col, hr: row, status: 'halt' });
    return blocker.id;
  }, landing);
  await order(page, landing, { immediate });
  if (!immediate) await advance(page);
  const afterPartial = await snapshot(page);
  assertMarch(afterPartial, second, fullAP - spent(route, 2), 'march', [landing], playerId);
  assert.deepEqual(await page.evaluate(({ col, row }) => G.units.filter(u => u.hq === col && u.hr === row).map(u => u.id),
    landing), [blockerId]);
  await advance(page);
  assertMarch(await snapshot(page), second, fullAP, 'march', [landing], playerId);
  await vacateFriends(page);
  await advance(page);
  assertMarch(await snapshot(page), landing, fullAP - costs[2], 'halt', [], playerId);
}

async function checkTurnsFromCity(page) {
  const route = await stage(page, { queued: true });
  const placement = await page.evaluate(() => {
    const { marcher, friends } = marchAudit;
    const { q, r } = CITY_MAP.xuchang;
    const origin = { col: q, row: r };
    const destination = hexNeighbors(q, r).find(p => !HEX_CITY[hkey(p.col, p.row)]);
    HEX_TERRAIN[hkey(destination.col, destination.row)] = 'plain';
    HEX_ROAD[hkey(destination.col, destination.row)] = true;
    Object.assign(marcher, { hq: q, hr: r, status: 'garrison' });
    Object.assign(friends[0], { hq: destination.col, hr: destination.row });
    return { origin, destination, cost: getHexMoveCost(destination.col, destination.row, 'cavalry', false) };
  });
  const { origin, destination, cost } = placement;
  await order(page, destination);
  for (let repeat = 0; repeat < 2; repeat++) {
    await advance(page);
    assertMarch(await snapshot(page), origin, route.fullAP, 'garrison', [destination], route.playerId);
    assert.equal(await page.evaluate(() => !!marchAudit.marcher._arrivedThisTurn), false);
  }
  await vacateFriends(page);
  await advance(page);
  assertMarch(await snapshot(page), destination, route.fullAP - cost, 'halt', [], route.playerId);
}

async function checkContact(page, mode) {
  const route = await stage(page, { queued: true, contact: 'enemy' });
  const { origin, landing, target, fullAP, playerId } = route;
  await order(page, target, { immediate: mode === 'immediate', attack: mode === 'removed' || mode === 'peace' });
  if (mode === 'immediate' || mode === 'queued') {
    if (mode === 'queued') await advance(page);
    assertMarch(await snapshot(page), landing, fullAP - spent(route, 3), 'halt', [target], playerId);
    await page.evaluate(() => { G.units = G.units.filter(u => u !== marchAudit.enemy); });
    await advance(page);
    assertMarch(await snapshot(page), landing, fullAP, 'halt', [target], playerId);
    return;
  }
  const retry = await snapshot(page);
  assertMarch(retry, origin, 0.25, 'march', [route.first, route.second, landing, target], playerId);
  await roundTrip(page);
  const reason = await page.evaluate(mode => {
    const { marcher, enemy } = marchAudit;
    if (mode === 'peace') {
      G.diplo[`${marcher.fac}-${enemy.fac}`].status = G.diplo[`${enemy.fac}-${marcher.fac}`].status = 'neutral';
      return '目标部队已非原敌对目标';
    }
    G.units = G.units.filter(unit => unit !== enemy);
    return '目标部队已失效';
  }, mode);
  await advance(page);
  assertMarch(await snapshot(page), origin, fullAP, 'halt', [], playerId);
  assert.equal(await page.evaluate(reason => G.logs.some(entry => entry.msg.includes(`${reason}，已取消行军`)), reason), true);
}

async function checkDiplomacy(page) {
  await coastal.openScenario(page, '214');
  const ids = await coastal.stage(page, 'siege');
  const before = await page.evaluate(cityId => {
    const { attacker, inside } = coastalAudit;
    attacker._apRemaining = 0.25;
    runAI = async () => {};
    processReinforcement = () => {};
    G._eventCooldown = Object.fromEntries(EVENT_DEFS.map(event => [event.id, 50]));
    if (!issueUnitMove(attacker, inside.col, inside.row, cityId)) throw new Error('Expected queued siege order');
    return [attacker.hq, attacker.hr, calcUnitAP(attacker)];
  }, ids.city);
  assert.equal(await page.evaluate(() => coastalAudit.attacker.hexPath.length), 1);
  await page.evaluate(() => {
    const { attacker, city } = coastalAudit;
    G.diplo[`${attacker.fac}-${city.fac}`].status = G.diplo[`${city.fac}-${attacker.fac}`].status = 'neutral';
  });
  await advance(page);
  assert.deepEqual(await page.evaluate(() => {
    const { attacker } = coastalAudit;
    return [attacker.hq, attacker.hr, attacker._apRemaining, attacker.status,
      attacker.hexPath, attacker.movePath, _pendingSiegeArrival,
      G.logs.some(entry => entry.msg.includes('目标城市的外交关系已变更，已取消行军'))];
  }), [...before, 'halt', [], [], null, true]);
}

async function checkChangedRoute(page, replace) {
  const route = await stage(page, { queued: true });
  const { origin, first, second, landing, target, fullAP, playerId } = route;
  await order(page, landing);
  assertMarch(await snapshot(page), origin, 0.25, 'march', [first, second, landing], playerId);
  await page.evaluate(({ col, row }) => { HEX_TERRAIN[hkey(col, row)] = 'impassable'; }, replace ? target : landing);
  if (replace) {
    assert.equal(await page.evaluate(({ col, row }) => issueUnitMove(marchAudit.marcher, col, row), target), false);
    assertMarch(await snapshot(page), origin, 0.25, 'march', [first, second, landing], playerId);
    await vacateFriends(page);
    await order(page, second);
    assertMarch(await snapshot(page), origin, 0.25, 'march', [first, second], playerId);
    await advance(page);
    assertMarch(await snapshot(page), second, fullAP - spent(route, 2), 'halt', [], playerId);
  } else {
    await advance(page);
    assertMarch(await snapshot(page), origin, fullAP, 'halt', [], playerId);
    assert.equal(await page.evaluate(() => G.logs.some(entry => entry.msg.includes('目标地点已不可通行，已取消行军'))), true);
  }
}

async function run(launch) {
  const cases = {
    'immediate-ap-wait': page => checkCorridor(page, 'immediate'),
    'turn-ap-wait': page => checkCorridor(page, 'queued'),
    'saved-ap-wait': page => checkCorridor(page, 'load'),
    'stop-waiting-order': page => checkCorridor(page, 'cancel'),
    'immediate-occupied-target': page => checkOccupiedDestination(page, true),
    'turn-occupied-target': page => checkOccupiedDestination(page, false),
    'wait-on-own-city': checkTurnsFromCity,
    'immediate-enemy-pause': page => checkContact(page, 'immediate'),
    'turn-enemy-pause': page => checkContact(page, 'queued'),
    'removed-attack-target': page => checkContact(page, 'removed'),
    'peace-cancels-attack-order': page => checkContact(page, 'peace'),
    'peace-cancels-siege-order': checkDiplomacy,
    'invalidated-destination': page => checkChangedRoute(page, false),
    'replace-with-legal-order': page => checkChangedRoute(page, true),
  };
  for (const [label, check] of Object.entries(cases)) {
    const { page, browser, consoleCollector } = await launch(`r128-march-${label}`);
    try {
      await check(page);
      consoleCollector.assertClean();
      console.log('PASS', label);
    } finally {
      await browser.close();
    }
  }
}

module.exports = { run };
