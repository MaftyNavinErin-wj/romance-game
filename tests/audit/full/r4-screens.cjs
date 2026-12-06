'use strict';

const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.PR_CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => dialog.dismiss());
    const at = selector => page.locator(selector);
    const action = (handler, scope = page) => scope.locator('[onclick="' + handler + '"]');
    const tab = name => at(".tab[onclick=\"switchTab('" + name + "')\"]").click();
    const right = at('#rightContent');
    const generic = at('#genericModal');
    const closeGeneric = () => action('closeModal()', generic).first().click();
    const breakdown = at('#bdTip');
    const clearBreakdown = async () => {
      await page.mouse.click(8, 8);
      assert.equal(await breakdown.isVisible(), false);
    };
    const assertText = async (locator, expected) => {
      await locator.waitFor();
      const text = await locator.innerText();
      assert.ok(text.includes(expected), JSON.stringify({ expected, text }));
    };
    const resources = () => page.evaluate(() => ({ ...G.factions[G.playerFac].res }));
    const snapshot = () => page.evaluate(() => {
      const c = G.cities[G.selCity];
      return {
        res: { ...G.factions[G.playerFac].res }, units: G.units.map(u => u.id),
        prefect: c.prefect, pop: c.pop, quality: c.popQuality, morale: c.morale,
        recruited: Boolean(c.recruitedThisTurn),
      };
    });

    await page.goto(pathToFileURL(path.resolve(__dirname, '../../../project_romance_v181.html')).href);
    await at('#titleScreen .ts-btn.primary').click();
    await at('#scenarioScreen .scenario-card').first().click();
    await at("#factionSelectOverlay [onclick*=\"startAs('shu'\"]").first().click();
    await at('#mapRoot').waitFor();
    const skip = at('#tut-skip, #tutOverlay .tut-skip');
    if (await skip.isVisible()) await skip.click();
    const initial = await page.evaluate(() => ({
      faction: G.playerFac,
      ownCities: Object.values(G.cities).filter(c => c.fac === G.playerFac).map(c => c.id),
      general: G.generals[G.playerFac].find(g => g.role !== 'ruler'),
    }));
    assert.equal(initial.faction, 'shu');

    // Open the first own city through the city list and compare displayed data against its state.
    await tab('city');
    const cityRow = right.locator(initial.ownCities.map(id => ".jun-city[onclick=\"selCity('" + id + "')\"]").join(',')).first();
    await cityRow.waitFor();
    const cityId = (await cityRow.getAttribute('onclick')).match(/selCity\('([^']+)'\)/)[1];
    assert.ok(initial.ownCities.includes(cityId));
    await cityRow.click();
    const city = await page.evaluate(id => {
      const c = G.cities[id];
      return { selected: G.selCity, name: c.name, pop: fmt(c.pop), storage: fmt(c.storage), prefect: c.prefect };
    }, cityId);
    assert.equal(city.selected, cityId);
    await assertText(right, city.name);
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => G.selCity), null);
    await cityRow.click();
    await assertText(right, city.name);
    await assertText(action("showPopBreakdown(event,'" + cityId + "')", right), city.pop);
    await assertText(action("showBreakdown(event,'storage','" + cityId + "')", right).last(), city.storage);
    await action("showPopBreakdown(event,'" + cityId + "')", right).click();
    await assertText(breakdown, city.name);
    await assertText(breakdown, city.pop);
    await clearBreakdown();
    for (const [resource, title] of Object.entries({
      quality: '人口质量', morale: '民心变化', gentry: city.name, food: '粮食产出',
      gold: '本城金产', wood: '木材产出', iron: '铁矿产出',
    })) {
      await action("showBreakdown(event,'" + resource + "','" + cityId + "')", right).click();
      await assertText(breakdown.locator('.bd-title'), title);
      assert.doesNotMatch(await breakdown.innerText(), /undefined|NaN/);
      await clearBreakdown();
    }
    await right.locator('summary').filter({ hasText: '属县详情' }).click();
    const countyRow = right.locator('[onclick^="showCountyTip("]').first();
    await countyRow.waitFor();
    const countyName = await countyRow.locator('span').first().innerText();
    await countyRow.click();
    await assertText(breakdown, countyName);
    await clearBreakdown();

    const baseline = await snapshot();
    await action("openPrefectModal('" + cityId + "')", right).click();
    await assertText(generic, city.name);
    const appoint = generic.locator('[onclick^="confirmSetPrefect("]').filter({ hasNotText: '当前太守' }).first();
    const candidate = (await appoint.getAttribute('onclick')).match(/,'([^']+)'\)/)[1];
    await assertText(appoint, candidate);
    await appoint.click();
    await assertText(generic.locator('#genericModalTitle'), '确认任命太守');
    await assertText(generic.locator('#genericModalBody'), candidate);
    assert.deepEqual(await snapshot(), baseline);
    await action("openPrefectModal('" + cityId + "')", generic).click();
    await assertText(generic, city.name);
    await closeGeneric();
    assert.equal(await generic.isVisible(), false);

    const recruit = at('#recruitModal');
    const openRecruit = () => action("openRecruitModal('" + cityId + "')", right).click();
    await openRecruit();
    await assertText(recruit, city.name);
    const confirm = recruit.locator('.rm-btn.confirm');
    await confirm.click();
    assert.deepEqual(await snapshot(), baseline, 'incomplete recruitment does not commit state');
    const mainCandidate = recruit.locator('[onclick^="rmPickGen(\'main\',"]').first();
    const recruitName = (await mainCandidate.getAttribute('onclick')).match(/,'([^']+)'\)/)[1];
    await assertText(mainCandidate, recruitName);
    await mainCandidate.click();
    const light = action("rmPickType('main','light')", recruit);
    if (await light.count()) await light.click();
    else await recruit.locator('[onclick^="rmPickType(\'main\',"]').first().click();
    await recruit.locator('[onclick^="rmAdjTroops(\'main\',"]').last().click();
    const draft = await page.evaluate(() => ({ name: _rm.mainGen, type: _rm.mainType, troops: _rm.mainTroops }));
    assert.equal(draft.name, recruitName);
    assert.ok(draft.type && draft.troops > 0);
    await action('closeRecruitModal()', recruit).click();
    assert.equal(await recruit.isVisible(), false);
    assert.deepEqual(await snapshot(), baseline, 'a drafted recruitment does not commit on cancel');
    await openRecruit();
    assert.equal(await page.evaluate(() => _rm.mainGen), null, 'reopen clears the cancelled draft');
    await action('closeRecruitModal()', recruit).click();

    const gold = action("showFacBreakdown(event,'gold','shu')", at('#leftPanel')).first();
    await assertText(gold, await page.evaluate(() => fmt(G.factions.shu.res.gold)));
    await gold.click();
    await assertText(breakdown, '金');
    await clearBreakdown();

    await tab('gen');
    const general = initial.general;
    await action("openGenProfile('" + general.name + "','shu')", right).click();
    const profile = at('#genProfileModal');
    assert.equal(await profile.locator('#gpmName').innerText(), general.name);
    await assertText(profile.locator('#gpmSubtitle'), await page.evaluate(() => getFactionDef('shu').full));
    assert.deepEqual((await profile.locator('.gpm-stat-val').allTextContents()).map(Number),
      [general.com, general.war, general.int, general.pol, general.cha]);
    await action("showLoyaltyBreakdown(event,'" + general.name + "','shu')", profile).click();
    await assertText(breakdown, general.name);
    assert.equal(await breakdown.locator('.bd-val').first().innerText(),
      String(await page.evaluate(name => G.genLoyalty[name], general.name)));
    await action('closeGenProfile()', profile).click();
    assert.equal(await profile.isVisible(), false);

    await tab('post');
    const eligiblePost = await page.evaluate(() => ALL_POSTS.find(post =>
      !Object.values(G.genPost).includes(post.name) && G.generals.shu.some(g =>
        g.role !== 'ruler' && !G.genPost[g.name] && (G.genMerit[g.name] || 0) >= post.merit))?.name);
    const vacancy = eligiblePost
      ? action("openPostAppoint('" + eligiblePost + "','shu')", right)
      : right.locator('[onclick^="openPostAppoint("]').first();
    const vacancyHandler = await vacancy.getAttribute('onclick');
    const postName = vacancyHandler.match(/'([^']+)'/)[1];
    const posts = await page.evaluate(() => ({ ...G.genPost }));
    await vacancy.click();
    const postModal = at('#postModal');
    let nomineeName = null;
    if (eligiblePost) {
      await assertText(postModal, postName);
      const nominee = postModal.locator('[onclick^="appointGenPostWithPreview("]').first();
      nomineeName = (await nominee.getAttribute('onclick')).match(/'([^']+)'/)[1];
      await nominee.hover();
      await assertText(at('#_tip'), nomineeName);
      await page.mouse.click(8, 8);
    }
    assert.equal(await postModal.isVisible(), false);
    assert.deepEqual(await page.evaluate(() => ({ ...G.genPost })), posts);

    await tab('scheme');
    await action('openStrategistModal()', right).click();
    await assertText(generic, '任命军师');
    const strategist = generic.locator('button[onclick^="setStrategist(\'shu\',\'"]').first();
    const strategistName = (await strategist.getAttribute('onclick')).match(/,'([^']+)'\)/)[1];
    const treasury = await resources();
    await strategist.click();
    assert.equal(await page.evaluate(() => G.factions.shu.strategist), strategistName);
    await assertText(right, '军师 ' + strategistName);
    assert.deepEqual(await resources(), treasury);

    await tab('dip');
    const gift = right.locator('button[onclick^="diploGift("][onclick$=",1)"]').first();
    const target = (await gift.getAttribute('onclick')).match(/'([^']+)'/)[1];
    const relState = () => page.evaluate(id => ({
      name: getFactionDef(id).name,
      direct: { ...G.diplo['shu-' + id] },
      reverse: { ...G.diplo[id + '-shu'] },
      bystanders: Object.entries(G.diplo).filter(([key]) => key !== 'shu-' + id && key !== id + '-shu'),
    }), target);
    const beforeGift = await relState();
    await right.locator('[onclick*="showDiploBreakdown(event,\'' + target + '\')"]').first().click();
    await assertText(breakdown, beforeGift.name);
    assert.equal(await breakdown.locator('.bd-val').first().innerText(), String(Math.round(beforeGift.direct.rel)));
    await clearBreakdown();
    await right.locator('[onclick*="showRepBreakdown(event,\'shu\')"]').first().click();
    await assertText(breakdown, '当前信誉');
    await clearBreakdown();
    await gift.click();
    const afterGift = await relState();
    assert.deepEqual(await resources(), { ...treasury, gold: treasury.gold - 500 });
    assert.ok(afterGift.direct.rel > beforeGift.direct.rel);
    assert.equal(afterGift.direct.rel, afterGift.reverse.rel);
    assert.deepEqual(afterGift.bystanders, beforeGift.bystanders);
    assert.equal(await action("diploGift('" + target + "',1)", right).count(), 0,
      'the target cannot receive a second gift this turn');

    for (const [name, label] of [['faction', '派系'], ['tech', '科技'], ['ethos', '价值观'], ['stats', '统计'], ['mil', '部队']]) {
      await tab(name);
      await assertText(right, label);
      assert.doesNotMatch(await right.innerText(), /undefined|NaN/);
    }
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ scenario: await page.evaluate(() => G.scenarioId), city: city.name,
      general: general.name, prefectCancelled: candidate, recruitCancelled: draft, postPreview: nomineeName,
      strategist: strategistName, gift: { target: beforeGift.name, cost: 500, before: beforeGift.direct.rel,
        after: afterGift.direct.rel } }));
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
