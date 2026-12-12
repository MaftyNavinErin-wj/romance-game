'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r11-breakdowns');
  const handler = value => page.locator(`[onclick="${value}"]:visible`).first();
  const tip = page.locator('#bdTip');
  const readRow = async label => {
    const rows = tip.locator('.bd-row').filter({ hasText: label });
    return (await rows.locator('.bd-total, .bd-val').last().innerText()).trim();
  };
  const dismiss = () => page.mouse.click(8, 8);
  try {
    page.setDefaultTimeout(5000);
    await start214ShuViaClicks(page);
    const setup = await page.evaluate(() => {
      const city = G.cities.chengdu;
      const prefect = G.generals.shu.find(g => g.pol >= 75 && GEN_TAGS[g.name]?.temperament === 'generous');
      city.prefect = prefect.name;
      city.morale = 69;
      city.popQuality = 70;
      city.buildings.school = 2;
      city.buildQueue = [{ id: 'farm', turns: 2 }];
      city._lastRecruitTurn = G.turn;
      city._lastRecruitPenalty = 1.1;
      selCity(city.id);
      return { prefect: prefect.name, morale: city.morale, quality: city.popQuality };
    });
    await handler("setCorvee('high')").click();
    assert.equal(await page.evaluate(() => G.factions.shu.corveeId), 'high');
    await handler("showBreakdown(event,'morale','chengdu')").click();
    assert.match(await tip.innerText(), /重徭·太守减半/);
    assert.equal(await readRow('本旬征兵'), '即时-1.10');
    assert.equal(await readRow('重徭'), '-0.25/旬（有在建项目）');
    const morale = Number(await readRow('净变化/旬'));
    await dismiss();

    await handler("showBreakdown(event,'quality','chengdu')").click();
    assert.equal(await readRow('重徭'), '-0.08/旬（有在建项目）');
    assert.equal(await readRow('学堂Lv2'), '+0.15/旬');
    assert.match(await tip.innerText(), new RegExp(setup.prefect + '·仁厚'));
    const quality = Number(await readRow('净恢复/旬'));
    await dismiss();
    const actual = await page.evaluate(() => {
      const city = G.cities.chengdu;
      processMorale(city);
      processPop(city);
      return { morale: city.morale, quality: city.popQuality };
    });
    assert.ok(Math.abs(actual.morale - setup.morale - morale) <= 0.0051);
    assert.ok(Math.abs(actual.quality - setup.quality - quality) <= 0.0051);
    console.log('PASS heavy corvee court action, prefect mitigation and city morale/quality tooltip totals against settlement');

    await page.evaluate(() => {
      const city = G.cities.chengdu;
      const location = CITY_MAP.chengdu;
      city.counties[0].loyalty = 15;
      city.counties[0].popShare = 0.25;
      G.units.push({
        id: 'audit-siege', fac: 'wu', hq: location.q, hr: location.r,
        status: 'siege', siegeTarget: city.id, squads: [{ genName: '吕蒙', troops: 1000, type: 'light' }],
      });
      G.diplo['shu-wu'].status = G.diplo['wu-shu'].status = 'enemy';
      renderRight();
    });
    await page.locator('#rightContent summary').filter({ hasText: '属县详情' }).click();
    await handler("showCountyTip(event,'chengdu',0)").click();
    assert.equal(await readRow('吕蒙攻心'), '-3.0');
    assert.match(await tip.innerText(), /隐匿户口/);
    assert.match(await tip.innerText(), /可能献城/);
    await dismiss();

    const diagnostic = await page.evaluate(() => {
      const city = G.cities.chengdu;
      city.occupied = 2;
      city.buildQueue = [];
      city.popQuality = 70;
      const probe = structuredClone(city);
      processPop(probe);
      renderRight();
      return +(probe.popQuality - city.popQuality).toFixed(2);
    });
    await handler("showBreakdown(event,'quality','chengdu')").click();
    assert.match(await tip.innerText(), /占领中/);
    assert.match(await tip.innerText(), /附近敌军/);
    const displayed = await readRow('净恢复/旬');
    assert.equal(displayed, '+0.02');
    assert.equal(Number(displayed), diagnostic);
    await dismiss();
    console.log('PASS besieger skill and county warnings, occupied city and hostile army quality settlement');

    for (const [level, expected] of [
      ['visible', /有驻军/], ['explored', /旧情报/], ['unexplored', /尚未探索此区域/],
    ]) {
      await page.evaluate(level => {
        const city = G.cities.jianye;
        const { q, r } = CITY_MAP[city.id];
        city.garrison = 600;
        G.fog.shu[hkey(q, r)] = { visible: FOG_VISIBLE, explored: FOG_EXPLORED, unexplored: FOG_UNEXPLORED }[level];
        // Render a selected city at each controlled fog state without updating vision sources.
        G.selCity = city.id;
        renderRight();
      }, level);
      assert.match(await page.locator('#rightContent').innerText(), expected);
      assert.equal(await handler("showPopBreakdown(event,'jianye')").count(), 0);
    }
    console.log('PASS visible enemy, previously explored and unexplored city details mask internal figures');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });


