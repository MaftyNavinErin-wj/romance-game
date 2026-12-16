'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { stage, snapshot, moveTo, advance, coords, spent } = require('./r40-march-contact.cjs');
const coastal = require('./r42-siege-coastal.cjs');

async function order(page, point, cityId) {
  return page.evaluate(({ point, cityId }) => {
    const unit = window.marchAudit?.marcher ?? window.coastalAudit.attacker;
    return issueUnitMove(unit, point.col, point.row, cityId);
  }, { point, cityId });
}

async function cityCorridor(page) {
  return page.evaluate(() => {
    const { marcher, friends } = marchAudit;
    const cityId = 'xuchang';
    const { q, r } = CITY_MAP[cityId];
    const origin = { col: q, row: r };
    const key = p => hkey(p.col, p.row);
    const land = p => HEX_TERRAIN[key(p)] && !HEX_CITY[key(p)];
    const route = [origin];
    while (route.length < 4) {
      const from = route.at(-1);
      const next = hexNeighbors(from.col, from.row).find(p =>
        land(p) && hexDist(q, r, p.col, p.row) === route.length);
      if (!next) throw new Error('No corridor from Xuchang');
      route.push(next);
    }
    for (const point of route) {
      for (const near of hexNeighbors(point.col, point.row).filter(land)) {
        HEX_TERRAIN[key(near)] = 'impassable';
      }
    }
    for (const point of route) {
      HEX_TERRAIN[key(point)] = 'plain';
      HEX_ROAD[key(point)] = true;
    }
    const [start, first, second, landing] = route;
    Object.assign(marcher, { hq: start.col, hr: start.row, status: 'garrison' });
    friends.forEach((friend, index) => Object.assign(friend, { hq: route[index + 1].col, hr: route[index + 1].row }));
    const costs = route.slice(1).map(p => getHexMoveCost(p.col, p.row, 'cavalry', false));
    return { origin, first, second, landing, cityId, costs, fullAP: calcUnitAP(marcher), playerId: marcher.id };
  });
}

async function checkPassage(page, mode) {
  const rollback = mode.startsWith('hidden');
  const atCity = mode === 'hidden-city';
  const staged = await stage(page, { queued: true, contact: rollback ? 'neutral-ambush' : 'none' });
  const route = atCity ? await cityCorridor(page) : staged;
  if (atCity) assert.equal(await order(page, route.landing), true);
  else await moveTo(page, route.playerId, route.landing);
  const queued = await snapshot(page);
  assert.deepEqual([queued.pos, queued.status, queued.ap, queued.path],
    [coords(route.origin), 'march', 0.25, [route.first, route.second, route.landing]]);
  const obstruction = await page.evaluate(({ mode, landing, second }) => {
    const { enemy, marcher } = marchAudit;
    if (mode === 'terrain-blocked') HEX_TERRAIN[hkey(landing.col, landing.row)] = 'impassable';
    if (mode === 'ap-blocked') {
      for (const p of [second, landing]) {
        HEX_TERRAIN[hkey(p.col, p.row)] = 'mountain';
        delete HEX_ROAD[hkey(p.col, p.row)];
      }
    }
    if (enemy) {
      Object.assign(enemy, { hq: landing.col, hr: landing.row });
      return { hidden: !isUnitVisibleOnMap(enemy, G.fog[marcher.fac]),
        hostile: isHostile(marcher.fac, enemy.fac), id: enemy.id };
    }
    return { costs: marcher.hexPath.map(p => getHexMoveCost(p.col, p.row, 'cavalry', false)) };
  }, { mode, landing: route.landing, second: route.second });
  if (rollback) {
    assert.equal(obstruction.hidden, true);
    assert.equal(obstruction.hostile, false);
  } else if (mode === 'terrain-blocked') {
    assert.deepEqual(obstruction.costs, [...route.costs.slice(0, 2), 999]);
  } else if (mode === 'ap-blocked') {
    assert.ok(obstruction.costs.every(cost => cost < 999));
    assert.ok(obstruction.costs.reduce((total, cost) => total + cost, 0) > route.fullAP);
  } else {
    assert.deepEqual(obstruction.costs, route.costs.slice(0, 3));
  }
  await advance(page);
  const after = await snapshot(page);
  const finished = mode === 'clear';
  assert.deepEqual([after.pos, after.status, after.path, after.ap], [
    coords(finished ? route.landing : route.origin), atCity ? 'garrison' : 'halt',
    finished || rollback ? [] : queued.path,
    route.fullAP - (finished ? spent(route, 3) : rollback ? spent(route, 2) : 0),
  ]);
  if (atCity) assert.deepEqual(after.movePath, [route.cityId]);
  assert.deepEqual(after.occupants, [route.playerId]);
  assert.deepEqual(after.friends, queued.friends);
  assert.deepEqual([after.troops, after.enemyTroops, after.queue, after.report, after.confirm],
    [queued.troops, queued.enemyTroops, 0, null, null]);
  return { obstruction, queued: { pos: queued.pos, path: queued.path },
    settled: { pos: after.pos, path: after.path, ap: after.ap, status: after.status } };
}

async function checkSiege(page, neutral) {
  const ids = await coastal.stage(page, 'siege');
  const placement = await page.evaluate(() => {
    const { attacker, inside, city } = coastalAudit;
    attacker._apRemaining = 0.25;
    runAI = async () => {};
    processReinforcement = () => {};
    G._eventCooldown = Object.fromEntries(EVENT_DEFS.map(event => [event.id, 50]));
    return { inside, outside: [attacker.hq, attacker.hr], fullAP: calcUnitAP(attacker), owner: city.fac };
  });
  await coastal.unit(page, ids.attacker).click();
  await coastal.clickCity(page);
  const queued = await page.evaluate(() => {
    const { attacker } = coastalAudit;
    return [attacker.status, attacker.hexPath, attacker.movePath, attacker._apRemaining, _pendingSiegeArrival];
  });
  assert.deepEqual(queued, ['march', [placement.inside], [ids.city], 0.25, null]);
  if (neutral) await page.evaluate(() => {
    const { attacker, city } = coastalAudit;
    G.diplo[`${attacker.fac}-${city.fac}`].status = G.diplo[`${city.fac}-${attacker.fac}`].status = 'neutral';
  });
  await advance(page);
  const modal = page.locator('#siegeArrivalModal');
  const result = await page.evaluate(() => {
    const { attacker, defender, city } = coastalAudit;
    return { pos: [attacker.hq, attacker.hr], status: attacker.status, path: attacker.hexPath,
      move: attacker.movePath, ap: attacker._apRemaining, target: attacker.siegeTarget ?? null,
      arrival: _pendingSiegeArrival, owner: city.fac, troops: [getUnitTroops(attacker), getUnitTroops(defender)] };
  });
  assert.deepEqual(result, { pos: placement.outside, status: neutral ? 'halt' : 'siege', path: [], move: [ids.city],
    ap: placement.fullAP, target: neutral ? null : ids.city, owner: placement.owner, troops: [5200, 4200],
    arrival: neutral ? null : { unitId: ids.attacker, cityId: ids.city } });
  if (neutral) assert.equal(await modal.count(), 0);
  else {
    await modal.locator('button[onclick*="\'siege\'"]').click();
    assert.equal(await modal.count(), 0);
    assert.equal(await page.evaluate(() => _pendingSiegeArrival), null);
  }
  return result;
}

async function checkOrderGuards(page) {
  const route = await stage(page, { queued: true });
  await page.evaluate(() => { marchAudit.marcher.status = 'garrison'; });
  const accepted = await order(page, route.landing);
  assert.equal(accepted, true);
  const queued = await snapshot(page);
  assert.deepEqual([queued.pos, queued.status, queued.path],
    [coords(route.origin), 'march', [route.first, route.second, route.landing]]);
  await page.evaluate(() => { delete marchAudit.marcher._apRemaining; });
  assert.equal(await order(page, route.landing), true);
  await page.waitForFunction(() => !_marchAnimating);
  const landed = await snapshot(page);
  assert.deepEqual([landed.pos, landed.status, landed.ap, landed.occupants, landed.path],
    [coords(route.landing), 'halt', route.fullAP - spent(route, 3), [route.playerId], []]);
  await page.evaluate(() => { marchAudit.marcher._apRemaining = 0; });
  const before = await snapshot(page);
  assert.equal(await order(page, route.target), false);
  assert.deepEqual(await snapshot(page), before);
  return { accepted, path: queued.path, landed: { pos: landed.pos, ap: landed.ap }, exhausted: before.ap };
}

async function run(launch = launchGame, only = process.argv[2]) {
  const cases = {
    clear: page => checkPassage(page, 'clear'),
    'terrain-blocked': page => checkPassage(page, 'terrain-blocked'),
    'ap-blocked': page => checkPassage(page, 'ap-blocked'),
    'hidden-field': page => checkPassage(page, 'hidden-field'),
    'hidden-city': page => checkPassage(page, 'hidden-city'),
    siege: page => checkSiege(page, false),
    neutral: page => checkSiege(page, true),
    guards: checkOrderGuards,
  };
  assert.ok(!only || Object.hasOwn(cases, only), `Unknown case: ${only}`);
  const { browser, page, consoleCollector } = await launch('r44-march-boundaries', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    for (const [label, check] of Object.entries(cases)) {
      if (only && only !== label) continue;
      await page.reload({ waitUntil: 'domcontentloaded' });
      if (label === 'siege' || label === 'neutral') await coastal.openScenario(page, '214');
      console.log('PASS', label, JSON.stringify(await check(page)));
    }
    consoleCollector.assertClean();
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
