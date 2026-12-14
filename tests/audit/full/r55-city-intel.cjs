'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r55-city-intel');
  const panel = page.locator('#rightContent');
  const button = handler => panel.locator('[onclick="' + handler + '"]');
  const open = id => button("selCity('" + id + "')").click();
  const back = () => panel.getByText('返回城池列表').click();
  const refresh = () => page.evaluate(() => renderRight());
  const cityText = () => panel.innerText();

  try {
    page.setDefaultTimeout(5000);
    await start214ShuViaClicks(page);
    const names = await page.evaluate(() => {
      const city = CITY_MAP.xuchang;
      const fog = G.fog.shu;
      fog[hkey(city.q, city.r)] = FOG_EXPLORED;
      G.fogSnap.shu.xuchang = { fac: 'wu', turn: 23 };
      Object.assign(G.cities.xuchang, { fac: 'wei', storage: 987654, pop: 150000 });
      return Object.fromEntries(['wei', 'wu'].map(id => [id, getFactionDef(id).name]));
    });
    await open('xuchang');
    assert.ok((await cityText()).includes('归属：' + names.wu + '（旧情报，第23旬）'));
    for (const field of ['人口', '驻军', '存粮', '民心', '建筑']) {
      assert.ok((await cityText()).includes(field + '：???'), field);
    }
    assert.match(await cityText(), /特色兵种：官渡霹雳车|霹雳车营/);
    assert.doesNotMatch(await cityText(), /987[,.]?654|本旬产出/);

    await page.evaluate(() => {
      delete G.fogSnap.shu.xuchang;
      G.initialCityFac.xuchang = 'wei';
    });
    await refresh();
    assert.ok((await cityText()).includes('归属：' + names.wei + '（旧情报，开局归属）'));
    await page.evaluate(() => {
      const { q, r } = CITY_MAP.xuchang;
      G.fog.shu[hkey(q, r)] = FOG_UNEXPLORED;
    });
    await refresh();
    assert.match(await cityText(), /尚未探索此区域/);
    assert.doesNotMatch(await cityText(), /归属：|人口：/);

    await page.evaluate(() => {
      const { q, r } = CITY_MAP.xuchang;
      G.fog.shu[hkey(q, r)] = FOG_VISIBLE;
    });
    await refresh();
    assert.match(await cityText(), /规模：中城（一般）/);
    await page.evaluate(() => { G.cities.xuchang.pop = 149999; });
    await refresh();
    assert.match(await cityText(), /规模：小城（偏僻）/);

    // An allied city shows economic details without issuing player orders.
    await page.evaluate(() => {
      G.diplo['shu-wei'] = { status: 'ally', rel: 90 };
      G.cities.xuchang.prefect = '曹操';
    });
    await refresh();
    assert.match(await cityText(), /曹操\s*太守/);
    assert.match(await cityText(), /本旬产出/);
    assert.equal(await panel.locator('button[onclick^="openPrefectModal"]').count(), 0);
    assert.equal(await panel.locator('.bld[onclick^="buildBld"]').count(), 0);
    assert.equal(await panel.getByText('驻防与野战', { exact: true }).count(), 0);
    await page.evaluate(() => { G.cities.xuchang.prefect = null; });
    await refresh();
    assert.equal(await panel.getByText('无太守', { exact: true }).count(), 1);
    await page.evaluate(() => { G.diplo['shu-wei'].status = 'enemy'; });
    await back();

    await open('chengdu');
    assert.match(await panel.locator('.tag-row').innerText(), /无当飞军/);
    assert.equal(await panel.locator('.fs-ok').innerText(), '自给有余 ∞旬');
    await back();

    // Use a naturally food-deficit city to set exact storage boundaries.
    const prefectPol = await page.evaluate(() => {
      const city = G.cities.bazhong;
      Object.assign(city, {
        prefect: '马超', pop: 99999, morale: 39, gentry: 50,
        tags: [...city.tags, '审计用无效标签'], counties: [],
        recruitedThisTurn: true,
        buildings: { ...city.buildings, granary: 3, wall: 0 },
        buildQueue: [],
      });
      G.genJoinSource['马超'] = 'capture';
      G.genJoinTurn['马超'] = G.turn;
      G.courtDecrees.push({ fid: 'shu', expiresAt: G.turn + 1, buffKey: 'milBuildCost', effectVal: -0.30 });
      city.storage = -getCityFoodNet(city) * 9;
      return GEN_MAP['马超'].pol;
    });
    await open('bazhong');
    assert.doesNotMatch(await panel.locator('.tag-row').textContent(), /审计用无效标签|undefined/);
    assert.equal(await panel.locator('.sec').filter({ hasText: '队列' }).getByText(/队列0\/1/).count(), 1);
    assert.equal(await panel.locator('.fs-warn').innerText(), '存粮紧张 可撑9.0旬');
    assert.match(await cityText(), /豪族 50 中立/);
    assert.doesNotMatch(await cityText(), /税收[+-]|征兵[+-]|守军士气[+-]|属县详情/);
    assert.equal(await panel.getByText('减半', { exact: true }).count(), 1);
    const halfGold = Math.round(Math.round(prefectPol / 5) / 2);
    const halfMorale = (Number((prefectPol / 400).toFixed(2)) / 2).toFixed(2);
    const halfRevolt = Math.round(prefectPol / 6);
    assert.ok((await cityText()).includes('任事减半：💰+' + halfGold + '% · 🌿+' + halfMorale + '/旬 · 叛乱-' + halfRevolt + '%'));

    const granary = panel.locator('.bld[title^="粮仓"]');
    assert.equal(await granary.getAttribute('title'), '粮仓 Lv3 - 已满级');
    assert.equal(await granary.locator('.bld-lv').innerText(), '●●● 满级');
    assert.equal(await granary.getAttribute('onclick'), '');
    assert.equal(await panel.locator('.bld[title^="城墙"] [title="朝议·军防工程"]').innerText().then(text => text.trim()), '💰-30%');
    assert.equal(await panel.locator('.bld[title^="市集"] [title^="太守减速"]').innerText().then(text => text.trim()), '⬇5%');
    assert.match(await panel.locator('.bar-fill').evaluateAll(nodes => nodes.map(node => node.getAttribute('style')).join('\n')), /#c03030,#ff6060/);
    const recruit = panel.getByRole('button', { name: /征募新部队.*本旬已征/ });
    await recruit.click();
    assert.equal(await page.getByText('本旬已征兵，请下旬再来', { exact: true }).count(), 1);

    await page.evaluate(() => {
      const city = G.cities.bazhong;
      city.pop = 100000;
      city.morale = 59;
      city.storage = -getCityFoodNet(city) * 18;
      const enemy = G.units.find(u => u.fac === 'wei');
      enemy.status = 'siege';
      enemy.siegeTarget = 'bazhong';
      enemy._siegeTurnCount = 4;
      city.siegeDecay = 0.25;
    });
    await refresh();
    assert.equal(await panel.locator('.fs-warn').innerText(), '储备充足 可撑18旬');
    assert.equal(await panel.getByText(/队列0\/2/).count(), 1);
    assert.match(await panel.locator('.bar-fill').evaluateAll(nodes => nodes.map(node => node.getAttribute('style')).join('\n')), /#8a6a10,#8a7040/);
    for (const [loyalty, warning] of [[85, '豪族协防 ×1.25'], [15, '豪族抗拒 ×0.50'], [25, '豪族不满 ×0.70']]) {
      await page.evaluate(loyalty => { G.cities.bazhong.gentry = loyalty; }, loyalty);
      await refresh();
      assert.match(await cityText(), /敌军围城中[\s\S]*已围城 4旬[\s\S]*衰减25%/);
      assert.equal(await panel.getByText(warning, { exact: true }).count(), 1);
    }

    await page.evaluate(() => { G.cities.bazhong.storage = 0; });
    await refresh();
    assert.equal(await panel.locator('.fs-crit').innerText(), '⚠ 粮食告急 可撑0.0旬');
    await page.evaluate(() => {
      const city = G.cities.bazhong;
      city.buildings.tradepost = 0;
      city.buildQueue = [{ id: 'tradepost', targetLevel: 1, totalTurns: 4, turnsLeft: 3 }];
    });
    await refresh();
    assert.equal(await panel.locator('.bld.building[title^="榷场"] .bld-lv').innerText(), '○○○ 建设中(3旬)');
    assert.equal(await panel.locator('.bld.building[title^="榷场"] .bld-prog').evaluate(el => el.style.width), '25%');
    assert.equal(await panel.getByText('🏬 榷场 Lv1', { exact: true }).count(), 1);

    assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
    console.log('PASS r55-city-intel');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
