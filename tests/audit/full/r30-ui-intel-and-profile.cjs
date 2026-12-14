'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r30-ui-intel-and-profile');
  const panel = page.locator('#rightContent');
  const profile = page.locator('#genProfileModal');
  const button = (parent, handler) => parent.locator(`[onclick="${handler}"]`);
  const closeProfile = () => button(profile, 'closeGenProfile()').click();
  try {
    page.setDefaultTimeout(5000);
    await start214ShuViaClicks(page);

    assert.deepEqual(await page.evaluate(() => [G.cities.nanyang.fac, getCityFogLevel('shu', 'nanyang') === FOG_VISIBLE]),
      ['wei', true]);
    const openNanyang = () => button(panel, "selCity('nanyang')").click();
    const returnToCities = () => panel.getByText('返回城池列表').click();
    const badges = panel.locator('.tag-row .tag-badge');
    await openNanyang();
    assert.equal(await badges.count(), 1);
    assert.match(await badges.first().textContent(), /平原.*农业沃土/);
    assert.match(await panel.innerText(), /大城（繁华）[\s\S]*有驻军/);
    assert.equal(await panel.getByText('本旬产出', { exact: true }).count(), 0);

    // 500 fails the strict >500 test. Exercise the unit lookup on both sides.
    await returnToCities();
    const unitId = await page.evaluate(() => {
      G.cities.nanyang.garrison = 500;
      const { q, r } = CITY_MAP.nanyang;
      const unit = G.units.find(u => u.fac === 'wei');
      for (const u of G.units.filter(u => u.fac === 'wei' && getUnitNodeId(u) === 'nanyang')) {
        u.hq = CITY_MAP.xuchang.q;
        u.hr = CITY_MAP.xuchang.r;
      }
      Object.assign(unit, { hq: q, hr: r });
      return unit.id;
    });
    await openNanyang();
    assert.match(await panel.innerText(), /驻军：\s*有驻军/);
    await returnToCities();
    await page.evaluate(id => {
      const { q, r } = CITY_MAP.xuchang;
      Object.assign(G.units.find(u => u.id === id), { hq: q, hr: r });
    }, unitId);
    await openNanyang();
    assert.match(await panel.innerText(), /驻军：\s*未见驻军/);
    await returnToCities();
    await page.evaluate(() => { G.cities.nanyang.garrison = 501; });
    await openNanyang();
    assert.match(await panel.innerText(), /驻军：\s*有驻军/);
    await returnToCities();
    await page.evaluate(() => G.cities.nanyang.tags.push('已失效城池标签'));
    await openNanyang();
    assert.equal(await badges.count(), 1);
    assert.doesNotMatch(await panel.textContent(), /已失效城池标签|undefined/);

    await returnToCities();
    await page.evaluate(() => { delete G.cities.nanyang.tags; });
    await openNanyang();
    assert.equal(await badges.count(), 0);
    assert.match(await panel.innerText(), /敌方城池无法查看详细内政信息/);
    await returnToCities();

    await page.locator('.tab[onclick="switchTab(\'gen\')"]').click();
    await button(panel, "openGenProfile('关羽','shu')").click();
    const shuSubtitle = (await profile.locator('#gpmSubtitle').innerText()).split(' · ')[0];
    assert.equal(await profile.locator('#gpmName').innerText(), '关羽');
    assert.ok(shuSubtitle);
    await closeProfile();

    const name = '名册测试武将';
    const absent = await page.evaluate(name => {
      G.generals.shu.push({ name, role: 'general', com: 62, war: 63, int: 64, pol: 65, cha: 66 });
      return [getGenOrigFac(name) === undefined, !Object.hasOwn(GEN_MAP, name)];
    }, name);
    assert.deepEqual(absent, [true, true]);
    // The global profile entry also accepts callers that supply only the general's name.
    await page.evaluate(name => openGenProfile(name), name);
    assert.equal(await profile.locator('#gpmName').innerText(), name);
    assert.equal((await profile.locator('#gpmSubtitle').innerText()).split(' · ')[0], shuSubtitle);
    assert.deepEqual(await profile.locator('.gpm-stat-val').allTextContents(), ['62', '63', '64', '65', '66']);
    await closeProfile();
    await page.evaluate(() => openGenProfile('查无此人测试'));
    assert.equal(await profile.isVisible(), false);
    assert.equal(await profile.locator('#gpmName').textContent(), name);
    assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
    console.log('PASS r30-ui-intel-and-profile');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
