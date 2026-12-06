'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

const action = (page, value) => page.locator(`[onclick="${value}"]:visible`).first();

async function run({ twoSquads = false, quality = 80, level = 15, recruitLevel = 5 }) {
  const { browser, page } = await launchGame('../../audit/full/army');
  try {
    await page.locator('#titleScreen .primary').click();
    await action(page, "onScenarioSelect('214')").click();
    await action(page, "startAs('wei','214')").click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
    const unitId = await page.evaluate(({ mixed, quality, level }) => {
      const city = G.cities.liangzhou;
      city.popQuality = quality;
      const unit = createUnit({
        fac: 'wei',
        spawnCityId: 'liangzhou',
        squads: [
          { genName: '贾诩', type: 'light', troops: 1000, maxTroops: 1000, morale: 80 },
          ...(mixed ? [{ genName: '牛金', type: 'light', troops: 5000, maxTroops: 5000, morale: 80 }] : []),
        ],
      });
      unit.level = level;
      unit.mobilizingTurns = 0;
      unit.status = 'garrison';
      G.units.push(unit);
      renderAll();
      return unit.id;
    }, { mixed: twoSquads, quality, level });
    const read = () => page.evaluate(id => {
      const unit = G.units.find(candidate => candidate.id === id);
      return {
        level: unit.level, troops: unit.squads.map(squad => squad.troops),
        capacity: unit.squads.map(squad => squad.maxTroops), mobilizing: unit.mobilizingTurns,
        gold: G.factions.wei.res.gold, iron: G.factions.wei.res.iron,
        quality: G.cities.liangzhou.popQuality, population: G.cities.liangzhou.pop,
      };
    }, unitId);
    await action(page, `onUnitLeftClick('${unitId}',event)`).click();
    await action(page, `openExpandModal('${unitId}',0)`).click();
    const modal = page.locator('#expandModal');
    assert.equal(await modal.locator('input[type=number]').inputValue(), '1000');
    const preview = (await modal.innerText()).match(/新兵等级Lv(\d+)\s*→\s*部队等级Lv(\d+)→Lv(\d+)/);
    assert.ok(preview, '扩编窗显示新兵等级与部队等级变化');
    const before = await read();
    await action(page, 'confirmExpand()').click();
    const after = await read();
    await modal.waitFor({ state: 'hidden' });
    const cityLevel = Number(preview[1]);
    assert.equal(cityLevel, recruitLevel, '新兵等级应包含本次扩编的兵源质量变化');
    assert.equal(Number(preview[2]), before.level);
    const oldTotal = before.troops.reduce((sum, troops) => sum + troops, 0);
    const expected = Math.round((oldTotal * before.level + 1000 * cityLevel) / (oldTotal + 1000));
    const observed = { twoSquads, preview: Number(preview[3]), cityLevel, expected, before, after };
    console.log(JSON.stringify(observed));
    assert.equal(after.level, expected);
    assert.deepEqual(after.troops, twoSquads ? [2000, 5000] : [2000]);
    assert.deepEqual(after.capacity, after.troops);
    assert.equal(after.mobilizing, 1);
    assert.equal(after.quality, before.quality - 1000 / before.population * 100);
    assert.deepEqual([before.gold - after.gold, before.iron - after.iron], [227, 9]);
    assert.equal(observed.preview, after.level, '同一次扩编的部队等级预览应和执行结果一致');
  } finally {
    await browser.close();
  }
}

async function main() {
  const cases = {
    'single-squad': {},
    'two-squads': { twoSquads: true },
    'quality-threshold': { quality: 70.01, level: 14, recruitLevel: 4 },
  };
  for (const [name, options] of Object.entries(cases)) {
    try {
      await run(options);
      console.log(`PASS ${name}`);
    } catch (error) {
      console.error(`FAIL ${name}`, error);
      process.exitCode = 1;
    }
  }
}

main();
