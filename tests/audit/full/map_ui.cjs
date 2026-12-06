'use strict';

const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

async function main() {
  const verify = process.argv.includes('--verify');
  const browser = await chromium.launch({
    executablePath: process.env.PR_CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    page.on('dialog', dialog => dialog.accept());
    const start = async () => {
      await page.locator('#titleScreen .ts-btn.primary').click();
      await page.locator('#scenarioScreen .scenario-card').first().click();
      await page.locator("#factionSelectOverlay [onclick*=\"startAs('shu'\" ]").first().click();
      await page.locator('#mapRoot').waitFor();
      if (await page.locator('#tut-skip, #tutOverlay .tut-skip').isVisible()) {
        await page.locator('#tut-skip, #tutOverlay .tut-skip').click();
      }
    };
    const read = () => page.evaluate(() => ({
      scenario: G.scenarioId,
      faction: G.playerFac,
      turn: G.turn,
      focus: document.activeElement.tagName,
      scale: _mapScale,
      transform: document.querySelector('#mapRoot').getAttribute('transform'),
      grid: _mapShowGrid,
      overlay: _activeOverlay,
      overlayTransform: document.querySelector('#ovRoot > g')?.getAttribute('transform') ?? null,
      listeners: [Boolean(window._mapDocMouseMove), Boolean(window._mapDocMouseUp)],
    }));
    const map = path.resolve(__dirname, '../../../project_romance_v181.html');
    await page.goto(pathToFileURL(map).href);
    await start();
    const cycle = async () => {
      await page.locator('button[onclick="resetMapView()"]').click();
      await page.locator('#ov-btn-gold').click();
      const highlighted = await read();
      await page.keyboard.press('=');
      const focusedKey = await read();
      await page.locator('#ov-btn-gold').click();
      const off = await read();
      await page.mouse.click(8, 8);
      const before = await read();
      await page.keyboard.press('=');
      const afterKey = await read();
      const bounds = await page.locator('#mapSvg').boundingBox();
      const x = bounds.x + bounds.width * 0.5;
      const y = bounds.y + bounds.height * 0.5;
      await page.mouse.move(x, y);
      await page.mouse.down({ button: 'middle' });
      await page.mouse.move(x + 50, y + 20, { steps: 5 });
      await page.mouse.up({ button: 'middle' });
      const afterDrag = await read();
      await page.mouse.wheel(0, -120);
      await page.waitForFunction(scale => _mapScale > scale, afterDrag.scale);
      const afterWheel = await read();
      return { highlighted, focusedKey, off, before, afterKey, afterDrag, afterWheel };
    };
    const first = await cycle();
    await page.waitForFunction(() => _zoomRenderTimer === null);
    await page.locator('#ov-btn-gold').click();
    const beforeStyle = await read();
    await page.locator('#ov-btn-mapstyle').click();
    const afterStyle = await read();
    await page.locator('#ov-btn-mapstyle').click();
    const afterRestoreStyle = await read();
    await page.locator('#ov-btn-food').click();
    const afterOverlaySwitch = await read();
    await page.locator('button[onclick*="backToTitle()"]').click();
    await start();
    const second = await cycle();
    console.log(JSON.stringify({ first, second, beforeStyle, afterStyle, afterRestoreStyle, afterOverlaySwitch, errors }, null, 2));
    assert.deepEqual(errors, []);
    assert.equal(beforeStyle.overlayTransform, beforeStyle.transform);
    assert.notEqual(afterStyle.grid, beforeStyle.grid);
    assert.equal(afterRestoreStyle.grid, beforeStyle.grid);
    for (const run of [afterStyle, afterRestoreStyle]) {
      assert.equal(run.overlay, 'gold');
      if (!verify) assert.equal(run.overlayTransform, null);
    }
    assert.equal(afterOverlaySwitch.overlay, 'food');
    assert.equal(afterOverlaySwitch.overlayTransform, afterOverlaySwitch.transform);
    for (const run of [first, second]) {
      assert.equal(run.highlighted.overlayTransform, run.highlighted.transform);
      assert.equal(run.focusedKey.scale, run.highlighted.scale);
      assert.equal(run.off.overlay, null);
      assert.equal(run.before.focus, 'BODY');
      assert.equal(run.afterWheel.scale > run.afterDrag.scale, true);
    }
    assert.equal(first.afterKey.scale > first.before.scale, true);
    assert.notEqual(first.afterDrag.transform, first.afterKey.transform);
    if (verify) {
      const regressions = [];
      if (second.afterKey.scale !== first.afterKey.scale) regressions.push('Keyboard zoom fails after restarting from the title');
      if (second.afterDrag.transform !== first.afterDrag.transform) regressions.push('Middle drag differs after restarting from the title');
      if ([afterStyle, afterRestoreStyle].some(run => run.overlayTransform !== run.transform)) regressions.push('The active overlay disappears on a map style change');
      assert.deepEqual(regressions, []);
    } else {
      assert.equal(second.afterKey.scale, second.before.scale);
      assert.equal(second.afterDrag.transform, second.afterKey.transform);
    }
  } finally {
    await browser.close();
  }
}

main().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
