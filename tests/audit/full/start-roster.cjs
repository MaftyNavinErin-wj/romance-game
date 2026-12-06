'use strict';
const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, context, page: title } = await launch('full-audit-start-roster');
  const failures = [];
  try {
    const scenarios = await title.evaluate(() => Object.values(SCENARIOS).map(scenario => ({
      id: scenario.id,
      factions: Object.entries(scenario.factions).filter(([, fac]) => fac.playable).map(([id, fac]) => ({
        id, ruler: fac.ruler, resources: fac.res, year: scenario.startYear,
        cities: Object.keys(scenario.cities).filter(key => scenario.cities[key].fac === id).sort(),
        capital: Object.entries(scenario.cities).find(([, city]) => city.fac === id && city.isCapital)?.[0],
      })),
    })));
    for (const scenario of scenarios) {
      for (const expected of scenario.factions) {
        const page = await context.newPage();
        try {
          const errors = [];
          page.on('pageerror', error => errors.push(error.message));
          await page.goto(title.url(), {waitUntil: 'domcontentloaded'});
          await page.locator('#titleScreen .primary').click();
          await page.locator(`[onclick="onScenarioSelect('${scenario.id}')"]`).click();
          const cards = page.locator('#factionSelectOverlay [onclick^="startAs"]');
          assert.equal(await cards.count(), scenario.factions.length);
          const card = page.locator(`[onclick="startAs('${expected.id}','${scenario.id}')"]`);
          const preview = await card.innerText();
          const capitalName = await page.evaluate(id => CITY_BASE[id]?.name, expected.capital);
          assert.ok(preview.includes('主公：' + expected.ruler));
          if (expected.capital) {
            assert.ok(capitalName && preview.includes('都城：' + capitalName));
          } else {
            console.log('No configured capital:', scenario.id, expected.id, preview.match(/都城：[^\n]+/)?.[0]);
          }
          await card.click();
          const skip = page.locator('.tut-skip');
          if (await skip.isVisible()) await skip.click();
          const actual = await page.evaluate(() => {
            const fid = G.playerFac;
            return {
              faction: fid, year: G.startYear, ruler: G.factionRulers[fid], turn: G.turn,
              resources: G.factions[fid].res,
              cities: Object.keys(G.cities).filter(key => G.cities[key].fac === fid).sort(),
              capitals: Object.keys(G.cities).filter(key => G.cities[key].fac === fid && CITY_MAP[key].isCapital),
            };
          });
          assert.equal(actual.faction, expected.id);
          assert.equal(actual.year, expected.year);
          assert.equal(actual.ruler, expected.ruler);
          assert.equal(actual.turn, 1);
          assert.deepEqual(actual.cities, expected.cities);
          assert.deepEqual(actual.capitals, expected.capital ? [expected.capital] : []);
          for (const [res, value] of Object.entries(expected.resources)) assert.equal(actual.resources[res], value, res);
          await page.locator('#btnTurn').click();
          await page.waitForFunction(() => G.turn === 2, null, {timeout: 5000});
          assert.deepEqual(errors, []);
          console.log('PASS', scenario.id, expected.id, expected.ruler, capitalName, actual.cities.length);
        } catch (error) {
          failures.push([scenario.id, expected.id, error.message]);
          console.error('FAIL', scenario.id, expected.id, error.message);
        } finally {
          await page.close();
        }
      }
    }
    console.log('Playable factions:', scenarios.map(s => [s.id, s.factions.length]), 'failed:', failures.length);
    assert.deepEqual(failures, []);
  } finally {
    await browser.close();
  }
}
if (require.main === module) {
  run().catch(error => { console.error(error); process.exitCode = 1; });
}

module.exports = { run };
