'use strict';

const assert = require('node:assert/strict');
const { prepare } = require('../../player_event_matrix');
const { launchGame } = require('../../visual_common');

const action = (page, value) => page.locator(`[onclick="${value}"]:visible`).first();

async function start(page) {
  await page.locator('#titleScreen .primary').click();
  await action(page, "onScenarioSelect('214')").click();
  await action(page, "startAs('wei','214')").click();
  if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
}

async function scholar(page, { quality, option }) {
  const id = 'scholar_visit';
  await page.evaluate(prepare, { id, choiceIndex: 0 });
  const before = await page.evaluate(quality => {
    const { ctx } = G._pendingEvent;
    if (quality === null) delete ctx.city.popQuality;
    else ctx.city.popQuality = quality;
    return { cityId: ctx.city.id, gold: G.factions.wei.res.gold };
  }, quality);
  const bonus = option === 0 ? 3 : 8;
  const button = action(page, `resolveEventChoice(${option})`);
  assert.match(await button.innerText(), new RegExp(`人口质量\\+${bonus}`));
  await button.click();
  const after = await page.evaluate(cityId => ({ quality: G.cities[cityId].popQuality, gold: G.factions.wei.res.gold }), before.cityId);
  assert.equal(before.gold - after.gold, option === 0 ? 100 : 200);
  assert.equal(after.quality, Math.min(100, (quality ?? 80) + bonus));
}

async function recruit(page, quality) {
  const screen = await page.evaluate(() => {
    const svg = document.getElementById('mapSvg');
    const center = hexToPixel(8, 18);
    const point = svg.createSVGPoint();
    point.x = center.x * _mapScale + _mapTx;
    point.y = center.y * _mapScale + _mapTy;
    const pixel = point.matrixTransform(svg.getScreenCTM());
    return [pixel.x, pixel.y];
  });
  if (quality === 0) {
    await page.evaluate(() => { G.cities.liangzhou.popQuality = 0; });
  }
  await page.mouse.click(...screen);
  if (quality === 0) {
    const description = page.locator('[onclick*="showBreakdown(event,\'quality\',\'liangzhou\')"]');
    assert.match(await description.innerText(), /质量 0%/);
  }
  await action(page, "openRecruitModal('liangzhou')").click();
  await action(page, "rmPickGen('main','贾诩')").click();
  await action(page, "rmPickType('main','light')").click();
  const modal = page.locator('#recruitModal');
  if (quality === null) await page.evaluate(() => { delete G.cities.liangzhou.popQuality; });
  await modal.locator('input[type=number]:visible').first().fill('7000');
  const before = await page.evaluate(() => ({ pop: G.cities.liangzhou.pop, gold: G.factions.wei.res.gold }));
  const expectedQuality = Math.max(20, (quality ?? 80) - 7000 / before.pop * 100);
  const delta = expectedQuality - (quality ?? 80);
  const sign = delta > 0 ? '+' : '';
  assert.ok((await modal.innerText()).includes(`民力影响：质量${sign}${delta.toFixed(1)}`));
  await action(page, 'confirmRecruit()').click();
  const after = await page.evaluate(() => {
    const unit = G.units.find(unit => unit.squads.some(squad => squad.genName === '贾诩'));
    return { quality: G.cities.liangzhou.popQuality, capacity: unit?.squads[0].maxTroops, level: unit?.level, gold: G.factions.wei.res.gold };
  });
  assert.equal(after.capacity, 7000);
  assert.equal(before.gold - after.gold, 1590);
  assert.equal(after.quality, expectedQuality);
  assert.equal(after.level, quality === 0 ? 1 : 5);
}

(async () => {
  const { browser, context, page: title } = await launchGame('../../audit/full/r3-population-quality-browser');
  const cases = {
    'scholar-lecture-zero': page => scholar(page, { quality: 0, option: 0 }),
    'scholar-book-zero': page => scholar(page, { quality: 0, option: 1 }),
    'scholar-lecture-legacy': page => scholar(page, { quality: null, option: 0 }),
    'scholar-book-legacy': page => scholar(page, { quality: null, option: 1 }),
    'scholar-book-cap': page => scholar(page, { quality: 98, option: 1 }),
    'recruit-zero': page => recruit(page, 0),
    'recruit-legacy': page => recruit(page, null),
  };
  try {
    for (const [name, test] of Object.entries(cases)) {
      if (process.argv[2] && !name.startsWith(process.argv[2])) continue;
      const page = await context.newPage();
      try {
        await page.goto(title.url(), { waitUntil: 'domcontentloaded' });
        await start(page);
        await test(page);
        console.log(name);
      } catch (error) {
        console.error(name, error);
        process.exitCode = 1;
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
