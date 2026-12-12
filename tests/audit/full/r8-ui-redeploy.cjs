'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

async function main() {
  const { browser, page } = await launchGame('r8-ui-redeploy');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const at = selector => page.locator(selector);
  const action = (handler, scope = page) => scope.locator(`[onclick="${handler}"]`);
  const modal = at('#genericModal');
  const right = at('#rightContent');
  const tip = at('#bdTip');
  const tab = name => at(`.tab[onclick="switchTab('${name}')"]`).click();
  try {
    page.setDefaultTimeout(5000);
    await start214ShuViaClicks(page);
    const { city, main, sub } = await page.evaluate(() => {
      const city = Object.values(G.cities).find(candidate => candidate.fac === 'shu');
      const deployed = getDeployedGens('shu');
      const [main, sub] = G.generals.shu.filter(g => !deployed.has(g.name) && g.role !== 'ruler');
      // Three ready entries and an unavailable entry isolate what the editor may consume.
      city.billetPool = [
        { genName: main.name, type: 'light', level: 3, troops: 700, maxTroops: 800 },
        { genName: sub.name, type: 'light', level: 3, troops: 600, maxTroops: 700 },
        { type: 'light', level: 3, troops: 500, maxTroops: 800 },
        { type: 'light', level: 3, troops: 400, maxTroops: 800, readyTurn: G.turn + 1 },
      ];
      return { city: city.id, main: main.name, sub: sub.name };
    });
    const snapshot = () => page.evaluate(id => ({
      pool: G.cities[id].billetPool,
      units: G.units.map(unit => unit.id),
      res: G.factions.shu.res,
    }), city);
    await tab('city');
    await action(`selCity('${city}')`, right).click();
    const recruit = at('#recruitModal');
    await action(`openRecruitModal('${city}')`, right).click();
    await recruit.locator('input[onchange="rmToggleSub(\'sub1\',this.checked)"]').check();
    assert.equal(await action("rmEditSlot('sub1')", recruit).evaluate(el => el.classList.contains('editing')), true);
    await action("rmEditSlot('main')", recruit).click();
    assert.equal(await action("rmEditSlot('main')", recruit).evaluate(el => el.classList.contains('editing')), true);
    await action('closeRecruitModal()', recruit).click();
    const baseline = await snapshot();

    const open = () => action(`openRedeployModal('${city}',0)`, right).click();
    const configure = async () => {
      await open();
      assert.match(await modal.locator('#genericModalTitle').innerText(), /重新编组/);
      await action('_rdpToggleSub(1,true)', modal).click();
      await action(`_rdpPickGen(1,'${sub}')`, modal).click();
      await action('_rdpEditSlot(0)', modal).click();
      assert.equal(await action('_rdpPickAux(0,3)', modal).count(), 0, 'a marching entry cannot be selected');
      await action('_rdpPickAux(0,2)', modal).click();
      assert.match(await modal.innerText(), /总兵力1,800/);
      await action('_rdpPickAux(0,2)', modal).click();
      assert.match(await modal.innerText(), /总兵力1,300/);
      await action('_rdpPickAux(0,2)', modal).click();
    };
    await configure();
    await action('closeModal()', modal).last().click();
    assert.deepEqual(await snapshot(), baseline, 'cancelling a redeploy leaves the units, pools and treasury intact');
    await configure();
    await action('_confirmRedeploy()', modal).click();
    assert.equal(await modal.isVisible(), false);
    const after = await snapshot();
    assert.deepEqual(after.pool, [baseline.pool[3]]);
    assert.deepEqual(after.res, baseline.res);
    assert.equal(after.units.length, baseline.units.length + 1);
    const unitId = after.units.find(id => !baseline.units.includes(id));
    const deployed = await page.evaluate(id => {
      const unit = G.units.find(unit => unit.id === id);
      return {
        troops: unit.squads.map(({ genName, troops }) => [genName, troops]),
        level: unit.level,
        mobilizing: unit.mobilizingTurns,
      };
    }, unitId);
    assert.deepEqual(deployed, { troops: [[main, 1200], [sub, 600]], level: 3, mobilizing: 2 });

    await tab('mil');
    await action(`onUnitLeftClick('${unitId}',event)`, right).click();
    await action(`showUnitBreakdown(event,'combat','${unitId}')`, right).first().click();
    assert.match(await tip.locator('.bd-title').innerText(), /战斗力|战力/);
    assert.doesNotMatch(await tip.innerText(), /undefined|NaN/);
    await page.mouse.click(8, 8);
    assert.equal(await tip.isVisible(), false);
    await action('G.selUnitId=null;renderAllLight()', right).click();
    const companion = await page.evaluate(({ unitId, city }) => {
      const unit = G.units.find(unit => unit.id === unitId);
      const deployed = getDeployedGens('shu');
      const general = G.generals.shu.find(g => !deployed.has(g.name) && g.role !== 'ruler');
      const companion = createUnit({ fac: 'shu', spawnCityId: city, squads: [
        { genName: general.name, type: 'light', troops: 950, maxTroops: 1000, morale: 80 },
      ] });
      Object.assign(companion, { hq: unit.hq, hr: unit.hr, status: 'camp', mobilizingTurns: 0 });
      G.units.push(companion);
      renderAllLight();
      return { id: companion.id, name: general.name };
    }, { unitId, city });
    await action(`onUnitLeftClick('${unitId}',event)`, right).click();
    const picker = at('#stackPicker');
    const companionRow = action(`onStackPickerSelect('${companion.id}',event)`, picker);
    const originalRow = action(`onStackPickerSelect('${unitId}',event)`, picker);
    assert.match(await companionRow.locator('.sp-name').innerText(), new RegExp(companion.name));
    assert.match(await companionRow.locator('.sp-status').innerText(), /营/);
    assert.match(await originalRow.locator('.sp-status').innerText(), /2旬/);
    await companionRow.click();
    assert.equal(await picker.isVisible(), false);
    assert.equal(await page.evaluate(() => G.selUnitId), companion.id);
    assert.deepEqual(errors, []);
    console.log('PASS recruitment slot switching, redeploy draft toggles and consuming selected pools, unit combat breakdown, stack picker');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
