'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

const teleport = '#_dbg_un_tp';

async function clickDestination(page, target) {
  const point = await page.evaluate(({ col, row }) => {
    const { x, y } = hexToPixel(col, row);
    const p = new DOMPoint(x, y).matrixTransform(document.getElementById('mapRoot').getScreenCTM());
    return { x: p.x, y: p.y };
  }, target);
  await page.mouse.click(point.x, point.y);
}

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r15-debug-teleport');
  try {
    assert.equal(await page.evaluate(() => typeof window._debug), 'undefined');
    assert.equal(await page.locator('#_dbg_corner').count(), 0);
    await page.goto(page.url() + '#debug');
    await page.reload({ waitUntil: 'domcontentloaded' });
    assert.equal(await page.evaluate(() => window._debug?.ready), false);
    const { playerId, enemyId } = await setup(page, 'field');
    await page.waitForFunction(() => window._debug?.ready);
    await page.locator('#_dbg_corner').click();
    const section = page.locator('[data-sec="un"] .dbg-section-header');
    await section.click();
    await page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${playerId}',"]`).click();
    const target = await page.evaluate(() => {
      const { player, enemy } = window.battleAudit;
      const other = hexNeighbors(player.hq, player.hr).find(p => !HEX_CITY[hkey(p.col, p.row)] &&
        (p.col !== enemy.hq || p.row !== enemy.hr) && !isWaterHex(p.col, p.row));
      Object.assign(player, { status: 'camp', hexPath: [other], movePath: ['liangzhou'] });
      return other;
    });
    const read = () => page.evaluate(() => {
      const { player, enemy } = window.battleAudit;
      return {
        mode: _debug.teleportMode, selection: G.selUnitId,
        pos: [player.hq, player.hr], status: player.status, ap: player._apRemaining,
        hexPath: player.hexPath, movePath: player.movePath,
        enemy: [enemy.hq, enemy.hr, getUnitTroops(enemy)],
      };
    });
    const before = await read();
    const button = page.locator(teleport);
    const arm = async () => {
      await button.click();
      assert.deepEqual((await read()).mode, { unitId: playerId });
      assert.match(await button.innerText(), /取消瞬移/);
    };
    await arm();
    await button.click();
    assert.deepEqual(await read(), before);
    await arm();
    const outside = await page.evaluate(() => {
      const box = document.querySelector('#mapSvg').getBoundingClientRect();
      return box.left > 6 && box.top > 6 && !document.elementFromPoint(6, 6)?.closest('#mapSvg');
    });
    assert.equal(outside, true);
    await page.mouse.click(6, 6);
    assert.deepEqual(await read(), { ...before, mode: { unitId: playerId } });
    assert.match(await page.locator('#_dbg_toast').innerText(), /未找到hex位置/);
    const margin = await page.evaluate(() => {
      const svg = document.querySelector('#mapSvg');
      const point = new DOMPoint(10, 370).matrixTransform(svg.getScreenCTM());
      const target = document.elementFromPoint(point.x, point.y);
      return { x: point.x, y: point.y, svgHit: !!target?.closest('#mapSvg') };
    });
    assert.equal(margin.svgHit, true);
    await page.mouse.click(margin.x, margin.y);
    assert.deepEqual(await read(), { ...before, mode: { unitId: playerId } });
    await clickDestination(page, target);
    assert.deepEqual(await read(), {
      ...before, pos: [target.col, target.row], status: 'halt', hexPath: [], movePath: [],
    });
    assert.match(await page.locator('#_dbg_toast').innerText(), /瞬移到/);
    assert.equal(await page.locator('#mapRoot').evaluate(root => root.style.cursor), '');
    assert.equal(await page.locator('#battleConfirmModal').isVisible(), false);

    await page.keyboard.press('Escape');
    await page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${enemyId}',"]`).click();
    await button.click();
    assert.deepEqual((await read()).mode, { unitId: enemyId });
    await page.evaluate(id => { G.units = G.units.filter(u => u.id !== id); }, enemyId);
    await clickDestination(page, target);
    assert.equal((await read()).mode, null);
    assert.match(await page.locator('#_dbg_toast').innerText(), /部队已不存在/);
    assert.deepEqual((await read()).pos, [target.col, target.row]);
    assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
    console.log('debug teleport to transformed map coordinates, cancel, and removed target');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
