'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

const run = battleCase('r134-map', async page => {
  const orders = await page.evaluate(() => {
    const { army, stage, at, tile } = battleFixture;
    const city = CITY_MAP.xuchang;
    const dest = { col: city.q, row: city.r };
    const key = hkey(...at(dest));
    const traversable = p => !HEX_CITY[hkey(...at(p))] && !isWaterHex(...at(p)) &&
      getHexMoveCost(...at(p), 'heavy') < 999;
    const route = p => hexAstar(...at(p), ...at(dest), 'heavy', 'wei');
    const near = hexNeighbors(...at(dest)).find(p => traversable(p) && route(p));
    const far = tile('plain', p => hexDist(...at(p), ...at(dest)) === 3 && route(p)?.path.length >= 4);
    const scout = army('wei', '张辽', 2500, { pos: far });
    const enemy = army('shu', '赵云', 2000, { pos: near });
    stage(scout, enemy);
    const svg = document.getElementById('mapSvg');
    // jsdom provides no screen CTM. Exercise the native handler's viewBox fallback at unit scale.
    svg.createSVGPoint = () => ({});
    svg.getScreenCTM = () => null;
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 960, height: 740 });
    _mapScale = 1; _mapTx = 0; _mapTy = 0;
    _fastForward = true;
    updateFog('wei');
    renderMap();

    const eventAt = (p, kind = 'click') => {
      const { x, y } = hexToPixel(...at(p));
      svg.dispatchEvent(new MouseEvent(kind, { bubbles: true, cancelable: true, clientX: x, clientY: y }));
    };
    const flag = u => document.querySelector(`#unitsLayer g[onclick^="onUnitLeftClick('${u.id}',"]`);
    const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    const snapshot = () => ({
      selected: G.selUnitId, city: G.selCity, pos: [scout.hq, scout.hr], ap: scout._apRemaining,
      status: scout.status, path: scout.hexPath, destinations: scout.movePath,
      preview: G._movePreview, confirms: _pendingBattleConfirms.length,
    });
    const place = p => {
      Object.assign(scout, { hq: p.col, hr: p.row, status: 'halt', hexPath: [], movePath: [] });
      G.selUnitId = scout.id;
      G.selCity = null;
      clearMovePreview();
      renderMap();
    };
    const messages = [];
    const notify = showNotif;
    showNotif = (message, kind) => { messages.push([message, kind]); return notify(message, kind); };
    const exitTerrain = hexNeighbors(...at(far)).map(p => {
      const k = hkey(...at(p));
      return [k, HEX_TERRAIN[k]];
    });
    try {
      place(far);
      click(flag(scout)); // Reselecting the selected flag cancels it.
      const toggled = snapshot();
      click(flag(scout));
      _suppressNextClick = true;
      eventAt(dest);
      const suppressed = snapshot();
      _marchAnimating = true;
      eventAt(dest);
      handleCityClick(city.id);
      const locked = snapshot();
      _marchAnimating = false;

      eventAt(dest);
      const preview = snapshot();
      const pathLabel = () => document.getElementById('unitPathsLayer').textContent;
      scout._apRemaining = 0;
      renderUnitsOnly();
      const deferredText = pathLabel();
      scout._apRemaining = 50;
      renderUnitsOnly();
      const currentText = pathLabel();
      delete scout._apRemaining;
      renderUnitsOnly();
      const unspentBadge = flag(scout).textContent;

      eventAt(dest, 'contextmenu');
      const cancelPreview = snapshot();
      eventAt(dest, 'contextmenu');
      const cancelSelection = snapshot();
      eventAt(dest, 'contextmenu');
      eventAt(dest);
      const selectedCity = snapshot();
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      const escapedCity = snapshot();

      place(far);
      eventAt(dest); eventAt(dest);
      const confirmed = snapshot();
      stage(scout);
      place(near);
      eventAt(dest);
      const nearby = snapshot();
      place(far);
      // Reproduce a route whose exits became impassable, using the real pathfinder.
      for (const [k] of exitTerrain) HEX_TERRAIN[k] = 'impassable';
      eventAt(dest);
      const blockedBare = snapshot();
      handleCityClick(city.id);
      const blockedMarker = snapshot();
      for (const [k, terrain] of exitTerrain) HEX_TERRAIN[k] = terrain;
      handleCityClick('missing');
      place(dest);
      handleCityClick(city.id);
      eventAt(dest); // A bare click on the selected army's own hex cancels selection.
      const self = snapshot();

      G.selUnitId = 'missing';
      eventAt(dest);
      const missing = snapshot();
      place(far);
      const brokenTarget = army('shu', '魏延', 1500, { hq: undefined });
      stage(scout, brokenTarget);
      G.selUnitId = scout.id;
      onUnitLeftClick(brokenTarget.id);
      const unlocated = snapshot();
      _checkInstantBattleTrigger(scout, 'missing');
      _checkInstantBattleTrigger(null);
      _checkInstantBattleTrigger(scout, brokenTarget.id);
      const noBattle = snapshot();
      stage(scout, enemy);
      place(near);
      Object.assign(enemy, { hq: dest.col, hr: dest.row });
      G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
      G.fog.wei[key] = FOG_VISIBLE;
      eventAt(dest);
      const visibleEnemy = snapshot();
      return { id: scout.id, dest, far: at(far), near: at(near), toggled, suppressed, locked, preview,
        deferredText, currentText, unspentBadge, cancelPreview, cancelSelection, selectedCity, escapedCity,
        confirmed, nearby, blockedBare, blockedMarker, self, missing, unlocated, noBattle, visibleEnemy, messages };
    } finally {
      for (const [k, terrain] of exitTerrain) HEX_TERRAIN[k] = terrain;
      showNotif = notify;
      _marchAnimating = false;
    }
  });
  const end = [orders.dest.col, orders.dest.row];
  assert.equal(orders.toggled.selected, null);
  assert.equal(orders.suppressed.selected, orders.id);
  assert.equal(orders.suppressed.preview, null);
  assert.deepEqual(orders.locked, orders.suppressed);
  assert.deepEqual(orders.preview.pos, orders.far);
  assert.deepEqual([orders.preview.preview.destCol, orders.preview.preview.destRow], end);
  assert.equal(orders.preview.preview.label, '许昌');
  assert.ok(orders.preview.preview.cost > 0 && orders.preview.preview.hexPath.length >= 3);
  assert.match(orders.deferredText, /许昌 约\d+旬/);
  assert.match(orders.currentText, /许昌 本旬抵达/);
  assert.match(orders.currentText, /再次点击确认/);
  assert.match(orders.unspentBadge, /\d/);
  assert.equal(orders.cancelPreview.preview, null);
  assert.equal(orders.cancelPreview.selected, orders.id);
  assert.equal(orders.cancelSelection.selected, null);
  assert.equal(orders.selectedCity.city, 'xuchang');
  assert.equal(orders.escapedCity.city, null);
  for (const ordered of [orders.confirmed, orders.nearby]) {
    assert.equal(ordered.status, 'march');
    assert.deepEqual(ordered.destinations, ['xuchang']);
    assert.deepEqual(ordered.path.at(-1), orders.dest);
    assert.equal(ordered.selected, null);
    assert.equal(ordered.preview, null);
  }
  for (const blocked of [orders.blockedBare, orders.blockedMarker, orders.unlocated, orders.noBattle]) {
    assert.equal(blocked.selected, orders.id);
    assert.deepEqual(blocked.pos, orders.far);
    assert.equal(blocked.status, 'halt');
    assert.equal(blocked.preview, null);
    assert.equal(blocked.path.length, 0);
    assert.equal(blocked.confirms, 0);
  }
  assert.equal(orders.self.selected, null);
  assert.equal(orders.missing.selected, null);
  assert.deepEqual(orders.messages.slice(0, 7), [
    ['无法到达该城市', 'warn'], ['无法到达该城市', 'warn'], ['找不到目标城市', 'warn'],
    ['已在该城市', 'warn'], ['无法定位目标部队', 'warn'], ['当前无法与所选部队交战', 'warn'],
    ['向赵云部进军', 'info'],
  ]);
  assert.deepEqual(orders.visibleEnemy.path.at(-1), orders.dest);
  assert.deepEqual(orders.visibleEnemy.destinations, []);
  assert.equal(orders.visibleEnemy.confirms, 0);

  const map = await page.evaluate(() => {
    const { army, stage, at, field, tile } = battleFixture;
    const root = document.getElementById('mapRoot');
    const svg = document.getElementById('mapSvg');
    const byId = id => document.getElementById(id);
    const scout = army('wei', '张辽', 2500);
    const enemy = army('shu', '赵云', 2000, { pos: hexNeighbors(...at(field))[0] });
    stage(scout, enemy);
    const fog = G.fog.wei;
    delete G.fog.wei;
    const noVisibleFog = _collectPlayerVisibleKeys().size;
    updateFog('wei');
    const noFogRecreated = !G.fog.wei;
    G.fog.wei = fog;
    delete G.fogControlKnown;
    markFogControlKnown('wei', 'xuchang');
    const known = !!G.fogControlKnown.wei.xuchang;
    const scoutDefault = getScoutINT(enemy);
    scout._scoutBonus = { precise: true, radius: 2, expiresAt: G.turn + 1 };
    const scoutPrecise = getScoutINT(enemy);
    scout._scoutBonus.expiresAt = G.turn;
    const scoutExpired = getScoutINT(enemy);
    const source = 'xuchang';
    const cities = G.cities;
    let ownPath;
    try {
      G.cities = { xuchang: cities.xuchang, omittedFromMap: { id: 'omittedFromMap', fac: 'wei' } };
      ownPath = findNearestOwnCityPath(source, 'wei');
    } finally {
      G.cities = cities;
    }
    const boundaries = {
      cost: calcHexPathCost([], 'heavy', false), water: isUnitOnWater(null),
      same: hexLineDraw(...at(field), ...at(field)), noRoad: roadHexPath(source, 'missing'),
      noCity: findNearestOwnCityPath('missing', 'wei'), noGrid: cityToGrid('missing'),
      noCityFog: getCityFogLevel('wei', 'missing') === FOG_UNEXPLORED,
    };

    byId('unitPathsLayer').remove();
    renderMap();
    const pathRestored = byId('unitPathsLayer')?.nextSibling === byId('citiesLayer');
    byId('unitPathsLayer').remove();
    renderUnitsOnly();
    const pathRestoredByUnits = byId('unitPathsLayer')?.nextSibling === byId('citiesLayer');
    const units = byId('unitsLayer');
    units.remove();
    renderUnitsOnly();
    const remainingMapIntact = byId('mapRoot') === root && byId('citiesLayer') !== null;
    if (!byId('unitsLayer')) root.appendChild(units);
    const eligibleLand = tile('plain', p => !_isFogClearTerrain(getTerrainAt(...at(p))));
    const gridFog = [];
    const oldGrid = _mapShowGrid;
    for (const grid of [false, true]) {
      _mapShowGrid = grid;
      const hex = hkey(...at(eligibleLand));
      for (const oldLevel of [FOG_EXPLORED, FOG_UNEXPLORED]) {
        _animateFogReveal([hex], { [hex]: oldLevel });
        const overlay = root.querySelector('.fog-reveal-anim');
        const path = overlay.firstElementChild;
        gridFog.push([path.getAttribute('fill'), path.getAttribute('stroke'), path.getAttribute('stroke-width'),
          overlay.nextSibling.id]);
      }
    }
    _mapShowGrid = oldGrid;
    const anchor = svg.nextSibling;
    const parent = svg.parentNode;
    svg.remove();
    renderMap();
    renderUnitsOnly();
    _animateFogReveal([], {});
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    const hiddenSafe = !byId('mapRoot');
    parent.insertBefore(svg, anchor);
    const inOrder = [byId('moveLayer'), byId('unitPathsLayer'), byId('citiesLayer')].map(el =>
      [...root.children].indexOf(el));
    return { noVisibleFog, noFogRecreated, known, scoutDefault, scoutPrecise, scoutExpired,
      ownPath: [ownPath.city.id, ownPath.cost], boundaries, field, pathRestored, pathRestoredByUnits,
      remainingMapIntact, gridFog, hiddenSafe, inOrder };
  });
  assert.deepEqual([map.noVisibleFog, map.noFogRecreated, map.known], [0, true, true]);
  assert.ok(map.scoutDefault < 100);
  assert.equal(map.scoutPrecise, 100);
  assert.equal(map.scoutExpired, map.scoutDefault);
  assert.deepEqual(map.ownPath, ['xuchang', 0]);
  assert.deepEqual(map.boundaries, {
    cost: 0, water: false, same: [map.field], noRoad: [], noCity: null, noGrid: { hq: 0, hr: 0 }, noCityFog: true,
  });
  assert.deepEqual([map.pathRestored, map.pathRestoredByUnits, map.remainingMapIntact, map.hiddenSafe], [true, true, true, true]);
  assert.ok(map.inOrder[0] < map.inOrder[1] && map.inOrder[1] < map.inOrder[2]);
  assert.deepEqual(map.gridFog, [
    ['rgba(112,116,112,.50)', 'none', '0', 'moveLayer'],
    ['rgba(35,39,42,.70)', 'none', '0', 'moveLayer'],
    ['rgba(170,160,138,.48)', 'rgba(155,145,125,.50)', '0.5', 'moveLayer'],
    ['rgba(110,100,80,.93)', 'rgba(95,85,68,.95)', '0.5', 'moveLayer'],
  ]);
});

module.exports = { run };
