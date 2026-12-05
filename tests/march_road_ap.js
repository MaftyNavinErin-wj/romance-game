'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

async function main() {
  const { browser, page } = await launchGame('march_road_ap');
  try {
    page.setDefaultTimeout(8000);
    await page.locator('#titleScreen .primary').click();
    await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
    await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
    const unitId = await page.evaluate(() => {
      if (document.getElementById('tutOverlay')) closeTutorial();
      return G.units.find(u => u.fac === 'wei' && u.squads[0]?.genName === '曹操').id;
    });
    await page.locator(`[onclick="onUnitLeftClick('${unitId}',event)"]`).dispatchEvent('click');
    await page.evaluate(() => handleCityClick('nanyang'));
    const preview = await page.evaluate(() => {
      const { cost, turns, hexPath } = G._movePreview;
      return { cost, turns, steps: hexPath.length };
    });
    assert.deepEqual(preview, { cost: 8.5, turns: 3, steps: 12 });
    await page.evaluate(() => handleCityClick('nanyang'));
    await page.waitForFunction(() => !_marchAnimating);
    const turnButton = page.locator('#btnTurn');
    const choices = page.locator('#eventModalBody [onclick^="resolveEventChoice"]');
    const progress = [];
    for (let turn = 1; turn <= 4; turn++) {
      if (turn > 1) {
        await turnButton.click();
        await page.waitForFunction(turn => G.turn === turn && !document.getElementById('btnTurn').disabled, turn);
        while (await page.evaluate(() => !!G._pendingEvent || G._eventQueue.length > 0)) {
          await choices.first().click();
        }
      }
      const status = await page.evaluate(id => {
        const unit = G.units.find(u => u.id === id);
        return { turn: G.turn, remaining: unit.hexPath.length, ap: unit._apRemaining, location: getUnitNodeId(unit) };
      }, unitId);
      progress.push(status);
      if (status.location === 'nanyang') break;
    }
    console.log('214 许昌→南阳', { preview, progress });
    assert.equal(progress.at(-1).location, 'nanyang');
    assert.equal(progress.at(-1).turn, preview.turns);
    assert.equal(progress[0].remaining, 8);
    assert.equal(progress[1].remaining, 5);
    assert.equal(progress.at(-1).ap, 0.5);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
