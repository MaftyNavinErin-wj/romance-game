'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { retreatIntoCity, snapshot } = require('./r19-retreat-foreign-city.cjs');

async function run(launch = launchGame) {
  for (const [owner, status] of [['shu', 'halt'], ['wei', 'garrison']]) {
    const { browser, page, consoleCollector } = await launch('r19-camp-foreign-city');
    try {
      const { playerId, retreated } = await retreatIntoCity(page, owner);
      await page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${playerId}',"]`).click();
      await page.locator(`button[onclick="setCamp('${playerId}')"]`).click();
      await page.locator(`button[onclick="cancelSpecialStatus('${playerId}')"]`).click();
      const queued = await snapshot(page);
      assert.equal(queued.status, 'camp');
      assert.ok(queued.countdown > 0);
      assert.deepEqual(queued.pos, retreated.pos);
      assert.equal(queued.owner, owner);

      await page.evaluate(() => {
        // Prevent a second AI attack from removing the retreating army before the countdown expires.
        runAI = async () => {};
        G._eventCooldown = Object.fromEntries(EVENT_DEFS.map(event => [event.id, 50]));
      });
      for (let turn = 0; turn < queued.countdown; turn++) {
        await page.locator('#btnTurn').click();
        await page.waitForFunction(() => !document.getElementById('btnTurn').disabled);
      }
      const settled = await snapshot(page);
      assert.deepEqual(settled.pos, queued.pos);
      assert.equal(settled.owner, owner);
      assert.equal(settled.countdown, 0);
      assert.equal(settled.turn, queued.turn + queued.countdown);
      assert.equal(settled.status, status, JSON.stringify({ queued, settled }));
      assert.ok(settled.troops > 0);
      assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
      console.log('camp', JSON.stringify({ retreated, queued, settled }));
    } finally {
      await browser.close();
    }
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
