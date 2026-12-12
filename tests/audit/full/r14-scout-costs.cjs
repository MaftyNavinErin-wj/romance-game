'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r14-scout-costs');
  const right = page.locator('#rightContent');
  const button = right.getByRole('button', { name: /细作探报/ });
  const target = right.locator('#scout-city');
  const state = () => page.evaluate(() => ({
    gold: G.factions.shu.res.gold, cooldown: G.strategyCD.shu.scout || 0, turn: G.turn,
    reveals: G.scoutReveals.map(({ fid, cityId, expiresAt }) => [fid, cityId, expiresAt]),
  }));
  try {
    page.setDefaultTimeout(5000);
    await start214ShuViaClicks(page);
    await page.evaluate(() => {
      const name = '张松';
      const person = getWildGenDef(name) || GEN_MAP[name];
      if (!G.generals.shu.some(g => g.name === name)) G.generals.shu.push({ ...(person || G.generals.shu[0]), name, role: 'minister' });
      window.auditRandom = Math.random;
      Object.assign(G.factions.shu.res, { gold: 800 });
      delete G.genPost[name];
      for (const city of Object.values(G.cities)) {
        if (city.prefect === name) city.prefect = null;
      }
      G.strategyCD.shu.scout = 0;
    });
    await page.locator(".tab[onclick=\"switchTab('scheme')\"]").click();
    assert.match(await button.innerText(), /800金/);
    const cityId = await target.inputValue();
    const original = await state();
    assert.equal(original.gold, 800);
    await page.evaluate(() => { G.factions.shu.res.gold = 799; });
    await button.click();
    assert.deepEqual(await state(), { ...original, gold: 799 });

    await page.evaluate(() => {
      G.genPost['张松'] = ALL_POSTS[0].name;
      G.factions.shu.res.gold = 400;
      Math.random = () => 0.999999;
      renderRight();
    });
    assert.match(await button.innerText(), /400金/);
    assert.match(await right.innerText(), /张松·献图/);
    await target.selectOption(cityId);
    const failure = await state();
    await button.click();
    assert.deepEqual(await state(), { ...failure, gold: 200, cooldown: 6 });
    assert.equal(await button.isDisabled(), true);
    assert.match(await button.getAttribute('title'), /剩6旬/);

    const before = await page.evaluate(id => {
      G.factions.shu.res.gold = 400;
      G.strategyCD.shu.scout = 0;
      Math.random = () => 0;
      const { q, r } = CITY_MAP[id];
      G.fog.shu[hkey(q, r)] = FOG_EXPLORED;
      renderRight();
      return getCityFogLevel('shu', id) === FOG_EXPLORED;
    }, cityId);
    assert.equal(before, true);
    await target.selectOption(cityId);
    await button.dblclick();
    const success = await state();
    assert.deepEqual(success, {
      ...failure, gold: 0, cooldown: 6, reveals: [['shu', cityId, failure.turn + 3]],
    });
    assert.equal(await page.evaluate(id => getCityFogLevel('shu', id) === FOG_VISIBLE, cityId), true);
    assert.match(await target.locator(`option[value="${cityId}"]`).innerText(), /侦察中/);

    await page.evaluate(() => {
      G.factions.shu.res.gold = 400;
      G.strategyCD.shu.scout = 0;
      Math.random = window.auditRandom;
      renderRight();
    });
    await target.selectOption(cityId);
    await button.click();
    assert.deepEqual(await state(), { ...success, gold: 400, cooldown: 0 });
    console.log('PASS scout price preview, stale affordability, discounted half-refund, duplicate protection and immediate vision');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });


