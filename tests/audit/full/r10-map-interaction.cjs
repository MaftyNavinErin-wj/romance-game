'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function clickHex(page, target, button = 'left') {
  const { x, y } = await page.evaluate(({ col, row }) => {
    const p = hexToPixel(col, row);
    const point = new DOMPoint(p.x, p.y).matrixTransform(document.getElementById('mapRoot').getScreenCTM());
    return { x: point.x, y: point.y };
  }, target);
  await page.mouse.click(x, y, { button });
}

function unitFlag(page, id) {
  return page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${id}',"]`);
}

const read = page => page.evaluate(() => {
  const { player } = window.battleAudit;
  return {
    selection: G.selUnitId,
    preview: G._movePreview,
    stackOpen: _stackPickerOpen,
    position: [player.hq, player.hr],
    ap: player._apRemaining,
    status: player.status,
  };
});

async function checkMap(page) {
  const { playerId } = await setup(page, 'field');
  const { near, far, stackedId } = await page.evaluate(() => {
    const { player, enemy } = window.battleAudit;
    G.units = [player];
    const stack = Object.assign(enemy, { fac: player.fac, hq: player.hq, hr: player.hr, status: 'camp' });
    G.units.push(stack);
    _mapScale = 2.4;
    const center = hexToPixel(player.hq, player.hr);
    _mapTx = 480 - center.x * _mapScale;
    _mapTy = 370 - center.y * _mapScale;
    const traversable = ({ col, row }) => !HEX_CITY[hkey(col, row)] && !isWaterHex(col, row) &&
      getHexMoveCost(col, row, 'heavy', false) < 999;
    const candidates = Object.keys(HEX_TERRAIN).map(hparse).filter(traversable);
    const near = candidates.find(p => hexDist(player.hq, player.hr, p.col, p.row) === 1);
    const far = candidates.find(p => hexDist(player.hq, player.hr, p.col, p.row) === 4 &&
      hexAstar(player.hq, player.hr, p.col, p.row, 'heavy', player.fac));
    renderAll();
    return { near, far, stackedId: stack.id };
  });
  const stackFlag = page.locator('#unitsLayer g[onclick^="onUnitLeftClick("]').last();
  const picker = page.locator('#stackPicker');
  const row = id => picker.locator(`[onclick^="onStackPickerSelect('${id}',"]`);
  await stackFlag.click();
  assert.equal(await picker.locator('.sp-row').count(), 2);
  assert.match(await row(stackedId).innerText(), /营/);
  await page.keyboard.press('Escape');
  assert.equal((await read(page)).stackOpen, false);
  await stackFlag.click();
  await row(playerId).click();
  assert.equal((await read(page)).selection, playerId);
  assert.equal((await read(page)).stackOpen, false);
  await stackFlag.click({ button: 'right' });
  assert.equal((await read(page)).selection, playerId);

  const before = await read(page);
  await clickHex(page, far);
  const preview = await read(page);
  assert.deepEqual([preview.preview.destCol, preview.preview.destRow], [far.col, far.row]);
  assert.ok(preview.preview.hexPath.length >= 4 && preview.preview.cost > 0);
  assert.deepEqual(preview.position, before.position);
  await clickHex(page, far, 'right');
  assert.equal((await read(page)).preview, null);
  assert.equal((await read(page)).selection, playerId);
  await clickHex(page, far, 'right');
  assert.equal((await read(page)).selection, null);

  await stackFlag.click();
  await row(playerId).click();
  await clickHex(page, near);
  await page.waitForFunction(() => !_marchAnimating);
  const moved = await read(page);
  assert.deepEqual(moved.position, [near.col, near.row]);
  assert.ok(moved.ap < before.ap);
  assert.equal(moved.preview, null);
  assert.equal(moved.selection, null);
  assert.equal(moved.status, 'halt');
  assert.equal(await page.locator('#battleConfirmModal').isVisible(), false);
  console.log('stack, unit right-click, map preview/right-click, short march:', JSON.stringify({ before, moved }));
}

async function checkContact(page, camp) {
  const { playerId, enemyId } = await setup(page, camp ? 'camp-assault' : 'field');
  const target = await page.evaluate(() => {
    const { player, enemy } = window.battleAudit;
    const eligible = ({ col, row }) => !HEX_CITY[hkey(col, row)] && !isWaterHex(col, row) &&
      getHexMoveCost(col, row, 'heavy', false) < 999;
    const dest = Object.keys(HEX_TERRAIN).map(hparse).filter(eligible).find(p => {
      if (hexDist(player.hq, player.hr, p.col, p.row) !== 2) return false;
      const path = hexAstar(player.hq, player.hr, p.col, p.row, 'heavy', player.fac);
      return path?.path.length === 3 && path.path.every(eligible) && path.cost <= player._apRemaining;
    });
    Object.assign(enemy, { hq: dest.col, hr: dest.row });
    updateFog(G.playerFac);
    renderAll();
    return dest;
  });
  const before = await read(page);
  await unitFlag(page, playerId).click();
  await unitFlag(page, enemyId).click();
  const modal = page.locator('#battleConfirmModal');
  await modal.waitFor({ timeout: 10000 });
  const after = await read(page);
  assert.notDeepEqual(after.position, before.position);
  assert.ok(after.ap < before.ap);
  assert.equal(after.selection, null);
  assert.equal(after.preview, null);
  const contact = await page.evaluate(() => ({
    animation: _marchAnimating,
    camp: !!_currentBattleConfirm?.campBattle,
    player: _currentBattleConfirm?.playerSide.map(u => u.id),
    enemy: _currentBattleConfirm?.enemySide.map(u => u.id),
    queue: _pendingBattleConfirms.length,
  }));
  assert.deepEqual(contact, { animation: false, camp, player: [playerId], enemy: [enemyId], queue: 0 });
  console.log('post-march confirmation:', JSON.stringify({ camp, target, before, after }));
}

async function run(launch = launchGame, only) {
  const cases = {
    map: checkMap,
    field: page => checkContact(page, false),
    camp: page => checkContact(page, true),
  };
  assert.ok(!only || cases[only], `Unknown case: ${only}`);
  for (const [name, check] of Object.entries(cases)) {
    if (only && only !== name) continue;
    const { browser, page, consoleCollector } = await launch('r10-map-interaction');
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
