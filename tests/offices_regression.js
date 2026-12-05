'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('./visual_common');

async function startScenario(page, scenario, faction) {
  await page.evaluate(([scenario, faction]) => {
    document.getElementById('titleScreen')?.remove();
    document.getElementById('scenarioScreen')?.remove();
    document.getElementById('factionSelectOverlay')?.remove();
    startAs(faction, scenario);
    if (document.getElementById('tutOverlay')) closeTutorial();
  }, [scenario, faction]);
}

async function appointPost(page, postName, genName) {
  await page.evaluate(name => openPostAppoint(name, G.playerFac), postName);
  await page.getByText(genName, { exact: true }).filter({ visible: true }).last().click();
}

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

async function selectPrefect(page, cityId, genName) {
  await page.evaluate(id => openPrefectModal(id), cityId);
  await page.locator('#genericModalBody').getByText(genName, { exact: true }).click();
}

async function confirmPrefect(page) {
  await page.locator('#genericModalBody').getByRole('button', { name: '确认', exact: true }).click();
}

async function changeStrategist(page, genName) {
  await page.evaluate(() => openStrategistModal());
  const selection = genName ?
    page.locator(`#genericModalBody button[onclick*="'${genName}'"]`) :
    page.locator('#genericModalBody').getByRole('button', { name: '撤销', exact: true });
  await selection.click();
}

async function zeroLoyalty(page) {
  await start214ShuViaClicks(page);
  const names = ['诸葛亮', '赵云', '庞统', '张飞'];
  const [, newPrefect, , newStrategist] = names;
  await page.evaluate(names => {
    G.cities.chengdu.prefect = names[0];
    G.factions.shu.strategist = names[2];
    for (const name of names) {
      G.genLoyalty[name] = G.loyaltyAccum[name] = 0;
    }
  }, names);
  await selectPrefect(page, 'chengdu', newPrefect);
  await confirmPrefect(page);
  await changeStrategist(page, newStrategist);
  const result = await page.evaluate(names => ({
    positions: [G.cities.chengdu.prefect, G.factions.shu.strategist],
    current: names.map(name => G.genLoyalty[name]),
    accumulated: names.map(name => G.loyaltyAccum[name]),
  }), names);
  console.log('37', result);
  assert.deepEqual(result, {
    positions: [newPrefect, newStrategist], current: [0, 8, 0, 5], accumulated: [0, 8, 0, 5],
  });
}

async function fractionalLoyalty(page) {
  await start214ShuViaClicks(page);
  await page.evaluate(() => {
    G.cities.chengdu.prefect = null;
    G.factions.shu.strategist = null;
    G.genLoyalty['赵云'] = 75;
    G.loyaltyAccum['赵云'] = 75.35;
    G.genLoyalty['张飞'] = 90;
    G.loyaltyAccum['张飞'] = 90.184444;
  });
  await selectPrefect(page, 'chengdu', '赵云');
  await confirmPrefect(page);
  await changeStrategist(page, '张飞');
  const result = await page.evaluate(() => ['赵云', '张飞'].map(name =>
    [G.genLoyalty[name], G.loyaltyAccum[name]]));
  console.log('38', result);
  assert.deepEqual(result, [[83, 83.35], [95, 95.184444]]);
}

async function cappedPrefectPreview(page) {
  await start214ShuViaClicks(page);
  await page.evaluate(() => {
    G.genLoyalty['赵云'] = 93;
    G.loyaltyAccum['赵云'] = 93.184444;
    G.genLoyalty['张飞'] = G.loyaltyAccum['张飞'] = 100;
    G.cities.chengdu.prefect = null;
    G.cities.hanzhong.prefect = null;
  });
  const results = [];
  for (const [cityId, name, initial] of [['chengdu', '赵云', 93], ['hanzhong', '张飞', 100]]) {
    await selectPrefect(page, cityId, name);
    const preview = await page.locator('#genericModalBody').innerText();
    await confirmPrefect(page);
    const loyalty = await page.evaluate(name => G.genLoyalty[name], name);
    results.push([preview.match(/本人忠诚 (\+\d+)/)?.[1], loyalty - initial]);
  }
  console.log('39', results);
  assert.deepEqual(results, [['+7', 7], ['+0', 0]]);
}

async function currentFactionInfluence(page) {
  await startScenario(page, '214', 'wu');
  const foundingTitle = page.locator('#rightContent [title^="创始团队 "]');
  await page.evaluate(() => switchTab('faction'));
  const before = await foundingTitle.getAttribute('title');
  await page.evaluate(() => switchTab('post'));
  await appointPost(page, '主簿', '程普');
  await page.evaluate(() => switchTab('faction'));
  const after = await foundingTitle.getAttribute('title');
  const post = await page.evaluate(() => G.genPost['程普']);
  console.log('45', { before, after, post });
  assert.equal(post, '主簿');
  assert.equal(before, '创始团队 11%');
  assert.equal(after, '创始团队 12%');
}

const checks = {
  36: schemePreviews, 37: zeroLoyalty, 38: fractionalLoyalty, 39: cappedPrefectPreview,
  45: currentFactionInfluence,
};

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
