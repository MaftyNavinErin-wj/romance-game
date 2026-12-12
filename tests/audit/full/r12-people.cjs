'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r12-people');
  const action = handler => page.locator(`[onclick="${handler}"]:visible`).first();
  const click = handler => action(handler).click();
  const profile = page.locator('#genProfileModal');
  const body = page.locator('#gpmBody');
  try {
    page.setDefaultTimeout(5000);
    await start214ShuViaClicks(page);
    const fixture = await page.evaluate(() => {
      const name = '赵云';
      const subjects = G.generals.shu.filter(g => ![name, '刘备'].includes(g.name)).map(g => g.name);
      G.intimacy = {};
      const strengths = [71, 61, 51, 41, 31, 21, 19, -19, -25, -35, -45, -55];
      const relations = strengths.map((value, index) => [subjects[index], value]);
      relations.forEach(([other, val], i) => {
        G.intimacy[i % 2 ? other + '|' + name : name + '|' + other] = val;
      });
      setRetainers(name, 1200, 'cavalry');
      G.genLoyalty[name] = 73;
      G.loyaltyAccum[name] = 73;
      addGenChronicle(name, '演练期间抵达成都。');
      return { name, relations, ruler: getFactionRuler('shu'), stats: ['com','war','int','pol','cha'].map(key => String(GEN_MAP[name][key])) };
    });
    await click("switchTab('gen')");
    await click(`openGenProfile('${fixture.name}','shu')`);
    assert.equal(await profile.locator('#gpmName').innerText(), fixture.name);
    assert.deepEqual(await body.locator('.gpm-stat-val').allTextContents(), fixture.stats);
    assert.match(await body.innerText(), /私人精锐\s*1,200人/);
    assert.match(await body.locator('.gpm-bio').innerText(), /演练期间抵达成都/);
    const relationships = body.locator('.gpm-sec').filter({ hasText: '亲密度' }).locator('xpath=following-sibling::div[1]');
    assert.deepEqual(await relationships.getByText(/^[+-]\d+$/, { exact: true }).allTextContents(),
      ['+71', '+61', '+51', '+41', '+31', '-55', '-45', '-35']);
    await click(`showLoyaltyBreakdown(event,'${fixture.name}','shu')`);
    assert.match(await page.locator('#bdTip').innerText(), /73/);
    await click('closeGenProfile()');
    await profile.waitFor({ state: 'hidden' });
    await click(`openGenProfile('${fixture.ruler}','shu')`);
    assert.equal(await body.locator('.gpm-loyalty').count(), 0);
    await profile.click({ position: { x: 5, y: 5 } });
    await profile.waitFor({ state: 'hidden' });
    console.log('PASS profile attributes, retained troops, history, relationship ordering and ruler loyalty visibility');

    const wild = await page.evaluate(() => {
      const eligible = getAllWildGenDefs().filter(g => !getAllRecruitedNames().has(g.name));
      const name = G.wildPool[0] || eligible[0].name;
      G.wildPool = [name];
      G.factions.shu.res.gold = 1499;
      G.wildRecruitCD = {};
      G.cities.chengdu.prefect = null;
      renderRight();
      return name;
    });
    const invite = action(`recruitWild('${wild}')`);
    assert.equal(await invite.isDisabled(), true);
    const getWildState = () => page.evaluate(name => {
      const fac = G.factions.shu;
      return {
        gold: fac.res.gold, roster: G.generals.shu.filter(g => g.name === name).length,
        pool: G.wildPool.includes(name), cd: G.wildRecruitCD[name] ?? null, turn: G.turn,
        source: G.genJoinSource[name] ?? null, loyalty: G.genLoyalty[name] ?? null,
      };
    }, wild);
    await page.evaluate(() => {
      G.factions.shu.res.gold = 4500;
      window.originalAuditRandom = Math.random;
      Math.random = () => 0.999999;
      renderRight();
    });
    const before = await getWildState();
    const chance = await page.evaluate(name => Math.round(getWildRecruitChance(name, 'shu').rate * 100), wild);
    assert.match(await invite.locator('..').innerText(), new RegExp('成功率\\s*' + chance + '%'));
    await invite.click();
    const refused = await getWildState();
    assert.deepEqual(refused, { ...before, gold: 3000, cd: { until: before.turn + 3, failCount: 1 } });
    assert.equal(await invite.isDisabled(), true);
    assert.match(await invite.innerText(), /3旬后可请/);

    await page.evaluate(() => {
      G.turn += 3;
      Math.random = () => 0;
      renderRight();
    });
    assert.match(await invite.innerText(), /2000.*第2请/);
    await invite.click();
    await page.evaluate(() => { Math.random = window.originalAuditRandom; });
    const recruited = await getWildState();
    assert.deepEqual(recruited, { ...refused, gold: 1000, cd: null, pool: false, roster: 1,
      turn: before.turn + 3, source: 'recruit',
      loyalty: await page.evaluate(name => getGenMeta(name).loyalty ?? 70, wild) });
    assert.equal(await invite.count(), 0);
    await click(`openGenProfile('${wild}','shu')`);
    assert.match(await body.locator('.gpm-bio').innerText(), /应.+之邀出仕/);
    await click('closeGenProfile()');

    await click("switchTab('faction')");
    assert.match(await page.locator('#rightContent .court-stage').innerText(), /军阀|一方之主|政权/);
    const vacancy = page.locator(".cv-link[onclick=\"selCity('chengdu')\"]");
    await vacancy.click();
    assert.equal(await page.evaluate(() => G.selCity), 'chengdu');
    await click("openPrefectModal('chengdu')");
    const name = `confirmSetPrefect('chengdu','${wild}')`;
    const candidate = action(name);
    const gain = await page.evaluate(name => getPrefectAppointmentLoyaltyGain(name), wild);
    assert.match(await candidate.innerText(), new RegExp('任命\\+' + gain + '忠诚'));
    await candidate.click();
    await page.locator('#genericModalBody').getByText('返回', { exact: true }).click();
    assert.equal(await page.evaluate(() => G.cities.chengdu.prefect), null);
    assert.deepEqual(await getWildState(), recruited);
    await candidate.click();
    await click(`setPrefect('chengdu','${wild}')`);
    assert.equal(await page.evaluate(() => G.cities.chengdu.prefect), wild);
    assert.equal((await getWildState()).loyalty, Math.min(100, recruited.loyalty + gain));
    await click("switchTab('faction')");
    assert.equal(await vacancy.count(), 0);
    console.log('PASS wild recruitment affordability, cooldown/retry, cost, profile and faction vacancy appointment');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });


