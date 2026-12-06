'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

async function main() {
  const { browser, page } = await launchGame('full-audit-r4-schemes');
  try {
    await page.locator('#titleScreen .primary').click();
    await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
    await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();

    const fixture = await page.evaluate(() => {
      const gen = G.units.filter(u => u.fac === 'shu').flatMap(u => u.squads)
        .map(sq => G.generals.shu.find(g => g.name === sq.genName))
        .find(g => g && g.role !== 'ruler');
      const name = gen.name;
      const city = G.cities.hanzhong;
      G.genLoyalty[name] = 20;
      G.loyaltyAccum[name] = 20;
      G.factions.shu.strategist = name;
      G.genPost[name] = ALL_POSTS[0].name;
      city.prefect = name;
      G.recruitableGens[name] = { fid: 'shu' };
      G.factions.wei.res.gold = 5000;
      Math.random = () => 0;
      const otherSquads = G.units.flatMap(unit => unit.squads).filter(squad => squad.genName !== name)
        .map(({ genName, troops }) => ({ genName, troops }));
      return { name, city: city.id, otherSquads };
    });
    await page.locator('[onclick="switchTab(\'scheme\')"]').click();
    await page.locator('#spy-gen-shu').selectOption(fixture.name);
    await page.locator('button[onclick^="stratSpy(\'shu\'"]').click();
    const result = await page.evaluate(({ name, city }) => ({
      onRoster: G.generals.shu.some(g => g.name === name),
      deployed: G.units.some(u => u.squads.some(sq => sq.genName === name)),
      prefect: G.cities[city].prefect === name,
      strategist: G.factions.shu.strategist === name,
      hasPost: Object.hasOwn(G.genPost, name),
      recruitable: Object.hasOwn(G.recruitableGens, name),
      wild: G.wildPool.includes(name),
      defectedFrom: getWildGenDef(name)?.defectedFrom,
      loyalty: G.genLoyalty[name],
      gold: G.factions.wei.res.gold,
      cooldown: G.strategyCD.wei.spy,
      log: G.logs[0]?.msg,
      keptSquads: G.units.flatMap(unit => unit.squads).filter(squad => squad.genName !== name)
        .map(({ genName, troops }) => ({ genName, troops })),
    }), fixture);
    const { keptSquads, log, ...state } = result;
    assert.deepEqual(state, {
      onRoster: false, deployed: false, prefect: false, strategist: false, hasPost: false,
      recruitable: false, wild: true, defectedFrom: 'shu', loyalty: 5, gold: 3800, cooldown: 8,
    });
    assert.deepEqual(keptSquads, fixture.otherSquads);
    assert.match(log, /愤而下野/);
    console.log('PASS 反间计下野清算', JSON.stringify(state));
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
