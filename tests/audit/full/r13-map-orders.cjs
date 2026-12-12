'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

const flag = (page, id) => page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${id}',"]`);
async function clickHex(page, target) {
  const point = await page.evaluate(({ col, row }) => {
    const { x, y } = hexToPixel(col, row);
    const p = new DOMPoint(x, y).matrixTransform(document.getElementById('mapRoot').getScreenCTM());
    return { x: p.x, y: p.y };
  }, target);
  await page.mouse.click(point.x, point.y);
}

const read = page => page.evaluate(() => {
  const { player } = window.battleAudit;
  return {
    pos: [player.hq, player.hr], ap: player._apRemaining, selection: G.selUnitId,
    preview: G._movePreview, status: player.status, path: player.hexPath,
    pending: _pendingSiegeArrival, confirms: _pendingBattleConfirms.length + Number(!!_currentBattleConfirm),
  };
});

async function checkLongOrder(page) {
  const { playerId } = await setup(page, 'field');
  const { first, target, path } = await page.evaluate(() => {
    const { player } = window.battleAudit;
    G.units = [player];
    renderAll();
    const isLand = ({ col, row }) => !HEX_CITY[hkey(col, row)] && !isWaterHex(col, row);
    const candidates = Object.keys(HEX_TERRAIN).map(hparse).filter(p => isLand(p) &&
      hexDist(player.hq, player.hr, p.col, p.row) === 3);
    const routes = candidates.map(p => ({ p, route: hexAstar(player.hq, player.hr, p.col, p.row, 'heavy', player.fac) }))
      .filter(({ route }) => route?.path.length === 4 && route.path.every(isLand));
    const [first, target] = routes;
    player._apRemaining = getHexMoveCost(target.route.path[1].col, target.route.path[1].row, 'heavy', false);
    return { first: first.p, target: target.p, path: target.route.path.slice(1) };
  });
  await flag(page, playerId).click();
  const before = await read(page);
  await clickHex(page, first);
  const { preview: firstPreview, ...firstState } = await read(page);
  const { preview: initialPreview, ...beforeState } = before;
  assert.equal(initialPreview, null);
  assert.deepEqual(firstState, beforeState);
  assert.deepEqual([firstPreview.destCol, firstPreview.destRow], [first.col, first.row]);
  await page.keyboard.press('Escape');
  assert.deepEqual(await read(page), { ...before, selection: null, preview: null });
  await flag(page, playerId).click();
  await clickHex(page, first);
  await clickHex(page, target);
  const preview = await read(page);
  assert.deepEqual(preview.pos, before.pos);
  assert.equal(preview.ap, before.ap);
  assert.deepEqual([preview.preview.destCol, preview.preview.destRow], [target.col, target.row]);
  assert.deepEqual(preview.preview.hexPath, path);
  await clickHex(page, target);
  await page.waitForFunction(() => !_marchAnimating);
  const moved = await read(page);
  assert.deepEqual(moved.pos, [path[0].col, path[0].row]);
  assert.equal(moved.ap, 0);
  assert.equal(moved.preview, null);
  assert.equal(moved.selection, null);
  assert.equal(moved.status, 'march');
  assert.deepEqual(moved.path, path.slice(1));
  assert.equal(moved.confirms, 0);
  console.log('long march', JSON.stringify(moved));
}

async function checkHostileCity(page) {
  const { playerId, enemyId } = await setup(page, 'field');
  await page.evaluate(() => {
    const { player, enemy } = window.battleAudit;
    const { q, r } = CITY_MAP.shangyong;
    const neighbor = hexNeighbors(q, r).find(p => !isWaterHex(p.col, p.row) && !HEX_CITY[hkey(p.col, p.row)]);
    Object.assign(player, { hq: neighbor.col, hr: neighbor.row });
    Object.assign(enemy, { hq: q, hr: r, status: 'garrison' });
    const center = hexToPixel(q, r);
    _mapTx = 480 - center.x * _mapScale;
    _mapTy = 370 - center.y * _mapScale;
    updateFog(G.playerFac);
    renderAll();
  });
  await flag(page, playerId).click();
  await flag(page, enemyId).click();
  const siege = page.locator('#siegeArrivalModal');
  await siege.waitFor();
  const arrived = await read(page);
  assert.equal(arrived.status, 'siege');
  assert.deepEqual(arrived.pending, { unitId: playerId, cityId: 'shangyong' });
  assert.equal(arrived.confirms, 0);
  assert.equal(await page.locator('#battleConfirmModal').isVisible(), false);
  await siege.getByRole('button', { name: /围而不攻/ }).click();
  assert.deepEqual(await read(page), { ...arrived, pending: null });
  console.log('hostile city garrison flag', JSON.stringify(arrived));
}

async function run(launch = launchGame, only) {
  const cases = { march: checkLongOrder, city: checkHostileCity };
  assert.ok(!only || cases[only], `Unknown case: ${only}`);
  for (const [name, check] of Object.entries(cases)) {
    if (only && only !== name) continue;
    const { browser, page, consoleCollector } = await launch('r13-map-orders');
    try {
      await check(page);
      assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
    } finally {
      await browser.close();
    }
  }
}

module.exports = { run };
if (require.main === module) run(launchGame, process.argv[2]).catch(error => { console.error(error); process.exitCode = 1; });
