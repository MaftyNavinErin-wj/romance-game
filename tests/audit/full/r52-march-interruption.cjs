'use strict';

const assert = require('node:assert/strict');
const { launchGame, saveSlot, reopenSlot } = require('../../visual_common');
const { stage, snapshot, moveTo, advance, coords, flag } = require('./r40-march-contact.cjs');

function marchState({ turn, pos, ap, status, path, movePath, troops, occupants, queue }) {
  return { turn, pos, ap, status, path, movePath, troops, occupants, queue };
}

const state = async page => marchState(await snapshot(page));

async function restoreFixture(page, route, road) {
  await page.evaluate(({ route, road }) => {
    window.marchAudit = {
      marcher: G.units.find(u => u.id === route.playerId),
      friends: route.friends.map(id => G.units.find(u => u.id === id)).filter(Boolean),
      battlePositions: [],
    };
    for (const p of [route.first, route.second, route.landing]) {
      const key = hkey(p.col, p.row);
      const flat = road || p === route.first;
      HEX_TERRAIN[key] = flat ? 'plain' : 'mountain';
      if (flat) HEX_ROAD[key] = true;
      else delete HEX_ROAD[key];
    }
    runAI = async () => {};
    processReinforcement = () => {};
    Math.random = () => 0.01;
  }, { route, road });
}

async function cancel(page, id) {
  await flag(page, id).click();
  await page.locator(`button[onclick="cancelUnitMove('${id}')"]`).click();
}

async function queuedControl(page, outcome) {
  const route = await stage(page, { queued: true });
  await page.evaluate(() => {
    G.units = [marchAudit.marcher];
    marchAudit.friends = [];
    marchAudit.marcher._apRemaining = getHexMoveCost(
      marchAudit.marcher.hq, marchAudit.marcher.hr, 'cavalry', false);
    renderAll();
  });
  await moveTo(page, route.playerId, route.landing);
  const queued = await state(page);
  assert.deepEqual([queued.pos, queued.status, queued.ap, queued.path],
    [coords(route.first), 'march', 0, [route.second, route.landing]]);

  if (outcome === 'cancel') {
    await cancel(page, route.playerId);
    assert.deepEqual(await state(page), { ...queued, status: 'halt', path: [] });
  }
  if (outcome === 'load') {
    await saveSlot(page, 1);
    page = await reopenSlot(page, 1);
    await restoreFixture(page, route, true);
    assert.deepEqual(await state(page), queued);
  }

  await advance(page);
  const after = await state(page);
  const cancelled = outcome === 'cancel';
  assert.deepEqual(after, { ...queued, turn: queued.turn + 1, status: 'halt', path: [],
    pos: coords(cancelled ? route.first : route.landing),
    ap: route.fullAP - (cancelled ? 0 : route.costs[1] + route.costs[2]) });
  return { queued, after };
}

async function friendlyWait(page, mode) {
  const route = await stage(page, { queued: true });
  const path = [route.first, route.second, route.landing];
  await restoreFixture(page, route, false);
  const detail = await page.evaluate(({ path, mode, fullAP }) => {
    const { marcher } = marchAudit;
    if (mode === 'manual') marcher._apRemaining = fullAP;
    const costs = path.map(p => getHexMoveCost(p.col, p.row, 'cavalry', false));
    return {
      costs,
      manual: getFriendlyPassageStop(marcher, path, fullAP, 'cavalry', false),
      acrossTurn: getFriendlyPassageStop(marcher, path, fullAP, 'cavalry', true),
    };
  }, { path, mode, fullAP: route.fullAP });
  assert.deepEqual([detail.manual, detail.acrossTurn], ['wait', 'wait']);
  await moveTo(page, route.playerId, route.landing);
  const queued = await state(page);
  assert.deepEqual([queued.pos, queued.status, queued.path], [coords(route.origin), 'march', path]);
  if (mode !== 'manual') await advance(page);
  const interrupted = await state(page);
  assert.deepEqual([interrupted.pos, interrupted.ap, interrupted.status, interrupted.path],
    [coords(route.origin), route.fullAP, mode === 'manual' ? 'march' : 'halt', path]);

  if (mode === 'load') {
    await saveSlot(page, 1);
    page = await reopenSlot(page, 1);
    await restoreFixture(page, route, false);
    assert.deepEqual(await state(page), interrupted);
  }
  if (mode === 'cancel') {
    await cancel(page, route.playerId);
    assert.deepEqual(await state(page), { ...interrupted, path: [] });
  }
  await page.evaluate(() => {
    const { q, r } = CITY_MAP.xuchang;
    for (const unit of marchAudit.friends) Object.assign(unit, { hq: q, hr: r, status: 'garrison' });
    updateFog(G.playerFac);
    renderAll();
  });
  await advance(page);
  const after = await state(page);
  assert.equal(after.turn, interrupted.turn + 1);
  assert.deepEqual([after.occupants, after.queue, after.troops], [[route.playerId], 0, queued.troops]);
  if (mode === 'manual') {
    assert.deepEqual([after.pos, after.ap, after.path, after.status],
      [coords(route.second), route.fullAP - detail.costs[0] - detail.costs[1], [route.landing], 'march']);
    return { detail, queued, interrupted, after };
  }
  if (mode === 'cancel') {
    assert.deepEqual(after, { ...interrupted, turn: interrupted.turn + 1, path: [] });
    return { detail, queued, interrupted, after };
  }
  assert.deepEqual(after, { ...interrupted, turn: interrupted.turn + 1 });
  if (mode !== 'load') {
    await moveTo(page, route.playerId, route.landing);
    const reissued = await state(page);
    assert.notDeepEqual(reissued.pos, queued.pos);
    return { detail, queued, interrupted, after, reissued };
  }
  return { detail, queued, interrupted, after };
}

async function changeShore(page, mode, ashore = false) {
  const route = await stage(page, { queued: true });
  const path = [route.first, route.second, route.landing];
  await restoreFixture(page, route, false);
  const destination = await page.evaluate(({ origin, first, mode, ashore }) => {
    const destination = hexNeighbors(origin.col, origin.row).find(p =>
      HEX_TERRAIN[hkey(p.col, p.row)] && !HEX_CITY[hkey(p.col, p.row)] &&
      hexDist(p.col, p.row, first.col, first.row) > 1);
    const key = hkey(destination.col, destination.row);
    HEX_TERRAIN[key] = ashore ? 'plain' : 'water';
    delete HEX_ROAD[key];
    if (ashore) {
      const originKey = hkey(origin.col, origin.row);
      HEX_TERRAIN[originKey] = 'water';
      delete HEX_ROAD[originKey];
    }
    if (mode !== 'turn') marchAudit.marcher._apRemaining = calcUnitAP(marchAudit.marcher);
    return destination;
  }, { ...route, mode, ashore });
  if (mode === 'replacement') {
    await moveTo(page, route.playerId, route.landing);
    const before = await state(page);
    assert.deepEqual([before.pos, before.status, before.path], [coords(route.origin), 'march', path]);
  }
  await flag(page, route.playerId).click();
  const point = await page.evaluate(({ col, row }) => {
    const center = hexToPixel(col, row);
    const matrix = document.getElementById('mapRoot').getScreenCTM();
    const { x, y } = new DOMPoint(center.x, center.y).matrixTransform(matrix);
    const target = document.elementFromPoint(x, y);
    return target?.closest('#mapSvg') && !target.closest('.unit-g,.city-g') ? { x, y } : null;
  }, destination);
  assert.ok(point, 'Shore destination must be clickable');
  await page.mouse.click(point.x, point.y);
  await page.waitForFunction(({ destination, mode }) => {
    const { marcher } = marchAudit;
    if (mode === 'turn') {
      return marcher.hexPath.length === 1 && marcher.hexPath[0].col === destination.col &&
        marcher.hexPath[0].row === destination.row;
    }
    return marcher.hq === destination.col && marcher.hr === destination.row;
  }, { destination, mode });
  await page.waitForFunction(() => !_marchAnimating);
  if (mode === 'turn') await advance(page);
  const landed = await state(page);
  assert.deepEqual([landed.pos, landed.ap, landed.status, landed.path, landed.movePath],
    [coords(destination), 0, 'halt', [], []]);
  if (mode !== 'replacement') return { destination, landed };
  await page.evaluate(() => {
    const { q, r } = CITY_MAP.xuchang;
    for (const unit of marchAudit.friends) Object.assign(unit, { hq: q, hr: r, status: 'garrison' });
    renderAll();
  });
  const nextAP = await page.evaluate(() => calcUnitAP(marchAudit.marcher));
  await advance(page);
  const after = await state(page);
  assert.deepEqual(after, { ...landed, turn: landed.turn + 1, ap: nextAP });
  return { destination, landed, after };
}

async function run() {
  const cases = {
    continue: page => queuedControl(page, 'continue'),
    cancel: page => queuedControl(page, 'cancel'),
    load: page => queuedControl(page, 'load'),
    'manual-wait': page => friendlyWait(page, 'manual'),
    'turn-wait': page => friendlyWait(page, 'turn'),
    'loaded-turn-wait': page => friendlyWait(page, 'load'),
    'cancel-turn-wait': page => friendlyWait(page, 'cancel'),
    'manual-embark': page => changeShore(page, 'manual'),
    'turn-embark': page => changeShore(page, 'turn'),
    'replace-with-embark': page => changeShore(page, 'replacement'),
    'replace-with-landing': page => changeShore(page, 'replacement', true),
  };
  const only = process.argv[2];
  assert.ok(!only || Object.hasOwn(cases, only), `Unknown case ${only}`);
  for (const [name, check] of Object.entries(cases)) {
    if (only && name !== only) continue;
    const { browser, page, consoleCollector } = await launchGame('r52-march-interruption', context =>
      context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
    try {
      const result = await check(page);
      consoleCollector.assertClean();
      const label = ['turn-wait', 'loaded-turn-wait'].includes(name) ? 'REPRO' : 'PASS';
      console.log(label, name, JSON.stringify(result));
    } finally {
      await browser.close();
    }
  }
}

if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
