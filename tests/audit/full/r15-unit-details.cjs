'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r15-unit-details');
  const hoverTip = page.locator('#_tip');
  const details = page.locator('#bdTip');
  const click = handler => page.locator(`#rightContent [onclick="${handler}"]:visible`).first().click();
  const numberRow = async label => Number((await details.locator('.bd-row').filter({ hasText: label })
    .locator('.bd-total').last().innerText()).replaceAll(',', ''));
  try {
    page.setDefaultTimeout(5000);
    await start214ShuViaClicks(page);
    const fixture = await page.evaluate(() => {
      const actual = G.units.find(unit => unit.fac === 'shu' && unit.squads.some(squad => squad.genName === '赵云'));
      const pos = CITY_MAP.chengdu;
      actual.hq = pos.q;
      actual.hr = pos.r;
      actual.status = 'garrison';
      actual.mobilizingTurns = 0;
      actual.squads[0].troops = 2317;
      actual.squads[0].maxTroops = 4000;
      actual.squads[0].morale = 29;
      actual.squads[0]._musterTarget = 0;
      actual._scoutBonus = { precise: true, expiresAt: G.turn + 2 };
      actual._noSupplyTurns = getUnitRationTurns(actual) + 2;
      const ally = createUnit({ fac: 'shu', spawnCityId: 'chengdu',
        squads: [{ genName: '黄忠', troops: 500, maxTroops: 500, morale: 70, type: 'archer' }] });
      const hidden = createUnit({ fac: 'wei', spawnCityId: 'chengdu',
        squads: [{ genName: '张辽', troops: 900, maxTroops: 900, morale: 80, type: 'light' }] });
      for (const unit of [ally, hidden]) { unit.hq = pos.q; unit.hr = pos.r; }
      hidden.status = 'ambush';
      G.units = [actual, ally];
      G.activeTab = 'mil';
      updateTabs();
      renderAll();
      window.auditHiddenAmbush = hidden;
      return {
        own: actual.id, ally: ally.id, hidden: hidden.id,
        troops: fmt(getUnitTroops(actual)), ap: calcUnitAP(actual),
        attack: Math.round(calcUnitATK(actual)), defense: Math.round(calcUnitDEF(actual)),
      };
    });
    const flag = id => page.locator(`#unitsLayer .unit-g[onmouseenter="showUnitTip(event,'${id}')"]`);
    await flag(fixture.own).hover({ force: true });
    await hoverTip.waitFor({ state: 'visible' });
    assert.match(await hoverTip.innerText(), /驻扎 · 成都 · AP\d+\/旬/);
    assert.match(await hoverTip.innerText(), /断粮第2旬/);
    assert.match(await hoverTip.innerText(), /同位置另有 1 支部队/);
    assert.match(await hoverTip.innerText(), /黄忠部/);
    assert.ok((await hoverTip.innerText()).includes('总兵力 ' + fixture.troops));

    await page.mouse.move(8, 8);
    await page.evaluate(() => { G.units.push(window.auditHiddenAmbush); renderAll(); });
    assert.equal(await flag(fixture.hidden).count(), 0);
    await flag(fixture.own).hover({ force: true });
    await hoverTip.waitFor({ state: 'visible' });
    const ambushHover = await hoverTip.innerText();
    assert.match(ambushHover, /同位置另有 1 支部队/);
    assert.doesNotMatch(ambushHover, /张辽/);
    await click(`onUnitLeftClick('${fixture.own}',event)`);
    const stack = page.locator('.sp-row');
    await stack.first().waitFor();
    assert.equal(await stack.count(), 2);
    assert.equal(await stack.filter({ hasText: '张辽' }).count(), 0);
    await page.locator(`.sp-row[onclick="onStackPickerSelect('${fixture.own}',event)"]`).click();
    await click(`showUnitBreakdown(event,'combat','${fixture.own}')`);
    assert.equal(await numberRow('合计攻击'), fixture.attack);
    assert.equal(await numberRow('合计防御'), fixture.defense);
    assert.match(await details.innerText(), /赵云·龙胆/);
    assert.match(await details.innerText(), /士气29 → 系数\s*0\.30/);
    await page.mouse.click(8, 8);
    for (const visibility of ['ordinary', 'ally']) {
      await page.evaluate(visibility => {
        const unit = window.auditHiddenAmbush;
        unit.status = visibility === 'ordinary' ? 'halt' : 'ambush';
        if (visibility === 'ally') G.diplo['shu-wei'].status = 'ally';
        G.selUnitId = null;
        renderAll();
      }, visibility);
      assert.equal(await flag(fixture.hidden).count(), 1);
      await flag(fixture.own).hover({ force: true });
      await hoverTip.waitFor({ state: 'visible' });
      assert.match(await hoverTip.innerText(), /同位置另有 2 支部队/);
      assert.match(await hoverTip.innerText(), /张辽/);
      await click(`onUnitLeftClick('${fixture.own}',event)`);
      assert.equal(await stack.count(), 3);
      assert.equal(await stack.filter({ hasText: '张辽' }).count(), 1);
      await page.keyboard.press('Escape');
      await page.mouse.move(8, 8);
    }
    console.log('PASS stack tooltip and picker hide enemy ambushes and retain ordinary and allied units');
    console.log('PASS stacked garrison tooltip, ration state, and per-unit combat breakdown totals');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });

