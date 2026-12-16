'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r23-rumor-stale-owner', context => context.route(/^https?:\/\//, route => route.abort()));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await start214ShuViaClicks(page);
    await page.evaluate(() => {
      G.factions.shu.res.gold = 600;
      G.strategyCD.shu.rumor = 0;
      G._factionSchemeCount = {};
      Math.random = () => 0;
      const neighbors = Object.values(G.cities).filter(c => c.fac === 'wu' && c.id !== 'jianye');
      window.r23Rumor = { fallback: neighbors.sort((a, b) => b.pop - a.pop)[0].id };
      G.cities.jianye.morale = G.cities[r23Rumor.fallback].morale = 60;
      r23Rumor.read = () => ({
        owner: G.cities.jianye.fac, morale: G.cities.jianye.morale,
        otherMorale: G.cities[r23Rumor.fallback].morale, gold: G.factions.shu.res.gold,
        cd: G.strategyCD.shu.rumor, uses: G._factionSchemeCount.shu ?? 0,
      });
    });
    await page.locator('.tab[onclick="switchTab(\'scheme\')"]').click();
    await page.locator('#rum-city-wu').selectOption('jianye');
    const rumor = page.locator('button[onclick^="stratRumor(\'wu\',"]');
    await page.evaluate(() => { G.cities.jianye.fac = 'shu'; });
    await rumor.click();
    const unchanged = {owner: 'shu', morale: 60, otherMorale: 60, gold: 600, cd: 0, uses: 0};
    assert.deepEqual(await page.evaluate(() => r23Rumor.read()), unchanged);
    const missing = await page.evaluate(() => {
      stratRumor('wu', 'removed-city');
      return r23Rumor.read();
    });
    assert.deepEqual(missing, unchanged);

    // With no city specified, the highest-population Wu city is still the target.
    const fallback = await page.evaluate(() => {
      stratRumor('wu');
      return r23Rumor.read();
    });
    assert.deepEqual(fallback, {...unchanged, otherMorale: 40, gold: 0, cd: 6, uses: 1});

    await page.evaluate(() => {
      G.cities.jianye.fac = 'wu';
      G.factions.shu.res.gold = 600;
      G.strategyCD.shu.rumor = 0;
      renderRight();
    });
    await page.locator('#rum-city-wu').selectOption('jianye');
    await rumor.click();
    assert.deepEqual(await page.evaluate(() => r23Rumor.read()),
      {owner: 'wu', morale: 40, otherMorale: 40, gold: 0, cd: 6, uses: 2});

    const guardLedger = await page.evaluate(() => {
      const fac = G.factions.shu;
      const cd = G.strategyCD.shu;
      stratRumor('wu', 'jianye');  // Repeat on the cooling-down strategy.
      const replay = r23Rumor.read();
      cd.rumor = 0;
      fac.res.gold = 599;
      stratRumor('wu', 'jianye');
      const poor = r23Rumor.read();
      fac.res.gold = 600;
      stratRumor('shu', 'chengdu');
      const self = r23Rumor.read();
      stratRumor('eliminated-side');
      const noCity = r23Rumor.read();
      Math.random = () => 0.999;
      stratRumor('wu', 'jianye');
      return {replay, poor, self, noCity, failed: r23Rumor.read()};
    });
    const replay = {owner: 'wu', morale: 40, otherMorale: 40, gold: 0, cd: 6, uses: 2};
    assert.deepEqual(guardLedger.replay, replay);
    assert.deepEqual(guardLedger.poor, {...replay, gold: 599, cd: 0});
    assert.deepEqual(guardLedger.self, {...replay, gold: 600, cd: 0});
    assert.deepEqual(guardLedger.noCity, guardLedger.self);
    assert.deepEqual(guardLedger.failed, {...replay, gold: 300, uses: 3});

    assert.deepEqual(errors, []);
    console.log('PASS stale rumor buttons do not charge or retarget and current targets still work');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
