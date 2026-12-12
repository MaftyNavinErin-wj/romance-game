'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r16-elite-formation');
  const action = handler => page.locator(`[onclick="${handler}"]:visible`).first();
  const click = handler => action(handler).click();
  const modal = page.locator('#recruitModal');
  const state = () => page.evaluate(() => ({
    resources: { ...G.factions.wei.res }, units: G.units.length,
    used: !!G.cities.xuchang.recruitedThisTurn,
    morale: G.cities.xuchang.morale, quality: G.cities.xuchang.popQuality,
  }));
  try {
    page.setDefaultTimeout(5000);
    await page.locator('#titleScreen .primary').click();
    await click("onScenarioSelect('214')");
    await click("startAs('wei','214')");
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
    const fixture = await page.evaluate(() => {
      const city = G.cities.xuchang;
      const names = G.generals.wei.filter(g => !getDeployedGens('wei').has(g.name) && !getRetainers(g.name)
        && !_getBilletRetainerType(g.name) && g.role !== 'ruler').slice(0, 5).map(g => g.name);
      G.units = G.units.filter(u => u.fac !== 'wei' || !u.squads.some(s => s.type === 'piliche'));
      const def = TROOP_TYPES.piliche;
      G.units.push(createUnit({ fac: 'wei', spawnCityId: city.id,
        squads: names.slice(2, 2 + def.maxSquads - 1)
          .map(genName => ({ genName, type: 'piliche', troops: 500, maxTroops: 500, morale: 80 })) }));
      Object.assign(G.factions.wei.res, { gold: 20000, wood: 20000, iron: 20000 });
      city._yibingBuff = { expiresAt: G.turn + 2 };
      selCity('liangzhou');
      return { main: names[0], sub: names[1], maxSquads: def.maxSquads, level: def.eliteLevel };
    });
    await click("openRecruitModal('liangzhou')");
    assert.equal(await action("rmPickType('main','piliche')").count(), 0);
    await click('closeRecruitModal()');
    await page.evaluate(() => selCity('xuchang'));
    await click("openRecruitModal('xuchang')");
    await click(`rmPickGen('main','${fixture.main}')`);
    await click("rmPickType('main','piliche')");
    assert.match(await modal.locator('.rm-troop-card.sel').innerText(), /⚔2\/3/);
    const sub = modal.locator("[onclick=\"rmEditSlot('sub1')\"] input");
    await sub.click();
    await click(`rmPickGen('sub1','${fixture.sub}')`);
    await click("rmPickType('sub1','piliche')");
    const beforeLimit = await state();
    await click('confirmRecruit()');
    assert.match(await page.locator('.notif').last().innerText(), /已达上限\(3队\)/);
    assert.deepEqual(await state(), beforeLimit);
    assert.equal(await modal.isVisible(), true);

    await click("rmPickType('sub1','light')");
    const cost = await page.evaluate(() => {
      const elite = TROOP_TYPES.piliche;
      const eliteCost = calcSlotMatCost('piliche', 2000);
      const lightCost = calcSlotMatCost('light', 500);
      return {
        gold: calcRecruitCost('wei', 'xuchang', 2500, elite.costMult),
        wood: (eliteCost.wood || 0) + (lightCost.wood || 0),
        iron: (eliteCost.iron || 0) + (lightCost.iron || 0),
        level: Math.max(elite.eliteLevel, getInitLevel(G.cities.xuchang)),
      };
    });
    const costBar = modal.locator('.rm-cost-bar');
    assert.match(await costBar.innerText(), /义兵-30%/);
    assert.equal(await costBar.locator('.rm-cost-ok').first().innerText(), cost.gold.toLocaleString('en-US'));
    for (const key of ['wood', 'iron']) {
      assert.ok((await costBar.locator('.rm-cost-ok').allTextContents()).includes(String(cost[key])));
    }

    await page.evaluate(() => { G.factions.wei.res.wood = 0; });
    const stale = await state();
    await click('confirmRecruit()');
    assert.match(await page.locator('.notif').last().innerText(), /木材不足/);
    assert.deepEqual(await state(), stale);
    await page.evaluate(wood => { G.factions.wei.res.wood = wood; }, beforeLimit.resources.wood);
    await click('confirmRecruit()');
    await modal.waitFor({ state: 'hidden' });
    const done = await state();
    assert.equal(done.used, true);
    assert.equal(done.units, beforeLimit.units + 1);
    for (const key of ['gold', 'wood', 'iron']) assert.equal(beforeLimit.resources[key] - done.resources[key], cost[key]);
    const raised = await page.evaluate(() => {
      const unit = G.units.at(-1);
      return {
        level: unit.level, capacity: unit.squads.map(s => [s.type, s.maxTroops]),
        quota: G.units.filter(u => u.fac === 'wei').flatMap(u => u.squads).filter(s => s.type === 'piliche').length,
      };
    });
    assert.deepEqual(raised, { level: cost.level, capacity: [['piliche', 2000], ['light', 500]], quota: fixture.maxSquads });
    console.log('PASS elite home-city restriction, mixed-slot quota, stale material balance, discount and exact settlement at cap');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });

