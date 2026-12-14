'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../visual_common');
const { stage, snapshot, moveTo, advance, reportClose, flag, coords, spent } = require('./full/r40-march-contact.cjs');

async function run(launch = launchGame, variant = 'instant-hit') {
  assert.ok(['instant-hit', 'instant-detected', 'neutral-instant', 'neutral-queued'].includes(variant));
  const { browser, page, consoleCollector } = await launch('r40-march-hidden-contact-repro');
  try {
    const neutral = variant.startsWith('neutral');
    const queued = variant.endsWith('queued');
    const route = await stage(page, {
      contact: neutral ? 'neutral-ambush' : 'mid-ambush',
      queued,
      roll: variant === 'instant-detected' ? 0.99 : 0.01,
    });
    const before = await snapshot(page);
    assert.equal(await flag(page, route.enemyId).count(), 0, 'Ambush flag appeared before contact');
    const preview = await moveTo(page, route.playerId, route.landing);
    const fullPath = [route.first, route.second, route.landing];
    assert.deepEqual([preview.hexPath, preview.cost, preview.label], [fullPath, spent(route, 3), null]);
    assert.ok(!preview.feedback.includes(route.enemyName), 'Preview exposed the ambusher identity');
    if (queued) await advance(page);
    if (!neutral) await reportClose(page).waitFor({ timeout: 15000 });
    const after = await snapshot(page);
    if (!neutral) await reportClose(page).click();
    const closed = await snapshot(page);
    console.log(JSON.stringify({ variant, route, preview, before, after, closed }));
    assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
    assert.deepEqual(closed.friends, before.friends);
    assert.equal(closed.status, 'halt');
    assert.equal(closed.queue, 0);
    assert.equal(closed.report, null);
    assert.equal(closed.confirm, null);
    if (neutral) {
      assert.equal(await flag(page, route.enemyId).count(), 0);
      const feedback = await page.locator('.notif, #elog').allTextContents();
      assert.ok(feedback.every(message => !message.includes(route.enemyName)), 'Block exposed the ambusher identity: '+JSON.stringify(feedback));
      assert.equal(after.enemyStatus, 'ambush');
      assert.deepEqual(after.battlePositions, []);
      assert.deepEqual([closed.troops, closed.enemyTroops], [before.troops, before.enemyTroops]);
    } else {
      assert.deepEqual(after.battlePositions, [{
        ambusher: route.enemyId, victim: route.playerId, pos: coords(route.first), ap: route.fullAP - spent(route, 1),
      }]);
      assert.equal(after.report.type, 'ambush');
      assert.equal(after.report.hit, variant === 'instant-hit');
      assert.deepEqual([closed.troops, closed.enemyTroops],
        [before.troops - after.report.victimLost, before.enemyTroops - after.report.ambushLost]);
      assert.deepEqual([closed.troops, closed.enemyTroops, closed.battlePositions],
        [after.troops, after.enemyTroops, after.battlePositions]);
    }
    assert.equal(closed.ap, route.fullAP - spent(route, neutral ? 2 : 1));
    assert.deepEqual(closed.occupants, [route.playerId], 'Marcher must halt on a legal field tile after contact');
    assert.deepEqual(closed.pos, coords(route.origin));
    if (queued) assert.deepEqual(closed.path, []);
    if (closed.path.length) assert.deepEqual(closed.path, fullPath);
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run(launchGame, process.argv[2]).catch(error => { console.error(error); process.exitCode = 1; });
