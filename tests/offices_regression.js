'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('./visual_common');

async function schemePreviews(page) {
  await start214ShuViaClicks(page);
  const before = await page.evaluate(() => {
    G.genPost['庞统'] = ALL_POSTS.find(post => post.tier === 3).name;
    G.factions.shu.res.gold = 5000;
    G._factionSchemeCount = {};
    const count = () => G._factionSchemeCount.shu || 0;
    const baseRate = 0.5 + Math.max(-0.15, Math.min(0.15, (getStrategistInt('shu') - 60) / 200));
    switchTab('scheme');
    renderRight();
    renderRight();
    Math.random = () => baseRate + 0.01;
    return { count: count(), baseRate, active: hasFacGen('shu', '庞统') && genHasOffice('庞统', 'shu') };
  });
  await page.locator('#rightContent button').filter({ hasText: '二虎竞食' }).click();
  const after = await page.evaluate(() => ({
    count: G._factionSchemeCount.shu,
    cooldown: G.strategyCD.shu.twoTigers,
    failed: G.logs.some(l => l.msg.includes('二虎竞食失败')),
  }));
  console.log('36', { before, after });
  assert.equal(before.active, true);
  assert.equal(before.count, 0);
  assert.deepEqual(after, { count: 1, cooldown: 8, failed: true });
}

const checks = { 36: schemePreviews };

async function main() {
  const ids = process.argv.slice(2);
  for (const id of ids.length ? ids : Object.keys(checks)) {
    assert.ok(Object.hasOwn(checks, id), `未知回归编号 ${id}`);
    const { browser, page, consoleCollector } = await launchGame(`offices_${id}`);
    try {
      await checks[id](page);
      assert.deepEqual(consoleCollector.issues.filter(issue =>
        issue !== '[console.error] Failed to load resource: net::ERR_NAME_NOT_RESOLVED'), []);
    } finally {
      await browser.close();
    }
  }
}

main().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
