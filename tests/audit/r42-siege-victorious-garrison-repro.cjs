'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../visual_common');
const { openScenario, stage, unit, clickCity, snapshot } = require('./full/r42-siege-coastal.cjs');

async function run() {
  const { browser, page } = await launchGame('r42-siege-victorious-garrison', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await openScenario(page, '214');
    const ids = await stage(page, 'attack');
    const before = await snapshot(page);
    await unit(page, ids.attacker).click();
    await clickCity(page);
    await page.getByRole('button', { name: /直接攻城/ }).click();
    await page.locator('#battleModal').waitFor();
    const after = await snapshot(page);
    assert.equal(after.report.type, 'siege');
    assert.equal(after.report.atkWins, false);
    assert.equal(after.city.owner, before.city.owner);
    const guard = after.units[1];
    assert.ok(guard.troops > 0);
    assert.equal(guard.status, 'garrison');
    assert.deepEqual(guard.hex, before.units[1].hex, '守城获胜的存活驻军应留在城内');
    assert.equal(guard.node, ids.city);
    console.log('PASS r42-siege-victorious-garrison');
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
