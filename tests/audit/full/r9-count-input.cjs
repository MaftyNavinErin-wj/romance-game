'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

const action = (page, handler) => page.locator('[onclick="' + handler + '"]:visible').first();

async function read(page) {
  return page.evaluate(() => ({
    res: G.factions.wei.res,
    quality: G.cities.liangzhou.popQuality,
    morale: G.cities.liangzhou.morale,
    units: G.units.filter(u => u.fac === 'wei').map(u => ({
      id: u.id, capacities: u.squads.map(sq => sq.maxTroops),
    })),
    billet: G.cities.liangzhou.billetPool,
  }));
}

async function run(kind, billetSize = 0) {
  const { browser, page } = await launchGame('r9-count-input', async ctx => {
    await ctx.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' }));
  });
  try {
    page.setDefaultTimeout(6000);
    await page.locator('#titleScreen .primary').click();
    await action(page, "onScenarioSelect('214')").click();
    await action(page, "startAs('wei','214')").click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
    const fixture = await page.evaluate(({ flow, billetSize }) => {
      const city = G.cities.liangzhou;
      if (flow === 'recruit') {
        const gen = _getIdleGens('wei').find(g => !getRetainers(g.name) && !_getBilletRetainerType(g.name));
        if (billetSize) {
          city.billetPool ||= [];
          city.billetPool.push({ genName: gen.name, type: 'light', troops: billetSize, maxTroops: billetSize });
        }
        return { gen: gen.name, min: Math.max(500, billetSize), max: getSquadMax('wei') };
      }
      const unit = createUnit({ fac: 'wei', spawnCityId: city.id, squads: [
        { genName: '于禁', type: 'light', troops: 1000, maxTroops: 1000, morale: 80 },
      ] });
      Object.assign(unit, { status: 'garrison', mobilizingTurns: 0 });
      G.units.push(unit);
      renderAll();
      return { id: unit.id, min: 500, max: Math.min(getSquadMax('wei') - (flow === 'expand' ? 1000 : 0), getUnitMax('wei') - 1000) };
    }, { flow: kind, billetSize });

    const [modalId, confirm, cancel] = {
      expand: ['expandModal', 'confirmExpand()', 'closeExpandModal()'],
      add: ['addSquadModal', 'confirmAddSquad()', 'closeAddSquadModal()'],
      recruit: ['recruitModal', 'confirmRecruit()', 'closeRecruitModal()'],
    }[kind];
    const modal = page.locator('#' + modalId);
    const input = modal.locator('input.rm-num-input');
    const open = async () => {
      if (kind === 'recruit') {
        if (await page.evaluate(() => G.selCity !== 'liangzhou')) {
          await action(page, "selCity('liangzhou')").click();
        }
        await action(page, "openRecruitModal('liangzhou')").click();
        await action(page, "rmPickGen('main','" + fixture.gen + "')").click();
        if (!billetSize) await action(page, "rmPickType('main','light')").click();
        return;
      }
      const selected = await page.evaluate(id => G.selUnitId === id, fixture.id);
      if (!selected) await action(page, "onUnitLeftClick('" + fixture.id + "',event)").click();
      if (kind === 'expand') {
        await action(page, "openExpandModal('" + fixture.id + "',0)").click();
      } else {
        await action(page, "openAddSquadModal('" + fixture.id + "')").click();
        await modal.locator('[onclick^="asPickGen("]').first().click();
      }
    };
    const selectAll = async () => {
      await input.focus();
      await page.keyboard.press('Control+a');
    };
    const type = async value => {
      await selectAll();
      await page.keyboard.type(value, { delay: 35 });
    };
    const assertFocusedValue = async value => {
      assert.equal(await input.inputValue(), value);
      assert.equal(await input.evaluate(el => el === document.activeElement), true);
    };

    const before = await read(page);
    await open();
    await type('1500');
    await assertFocusedValue('1500');
    await selectAll();
    await page.keyboard.press('Backspace');
    await assertFocusedValue('');
    await page.keyboard.type('1250');
    await assertFocusedValue('1250');
    await selectAll();
    await page.keyboard.insertText('1500');
    await assertFocusedValue('1500');
    await type('1');
    await modal.locator('.rm-cost-bar').click();
    assert.equal(await input.inputValue(), String(fixture.min));
    await type('99999');
    await modal.locator('.rm-cost-bar').click();
    assert.equal(await input.inputValue(), String(fixture.max));
    await type('1500');
    await action(page, cancel).click();
    assert.deepEqual(await read(page), before);

    await open();
    await type('1500');
    const typeId = await page.evaluate(flow => flow === 'recruit' ? _rm.mainType :
      flow === 'add' ? _as.type : G.units.find(u => u.id === _ex.unitId).squads[_ex.squadIdx].type, kind);
    const newTroops = 1500 - billetSize;
    const costs = await page.evaluate(({ typeId, newTroops }) => ({
      gold: calcRecruitCost('wei', 'liangzhou', newTroops, TROOP_TYPES[typeId].costMult || 1),
      ...calcSlotMatCost(typeId, newTroops),
    }), { typeId, newTroops });
    const preview = await modal.locator('.rm-cost-bar .rm-cost-ok').allTextContents();
    assert.deepEqual(preview.map(v => Number(v.replaceAll(',', ''))), Object.values(costs));
    await action(page, confirm).dblclick();
    await modal.waitFor({ state: 'hidden' });
    const after = await read(page);
    await page.evaluate(flow => {
      if (flow === 'expand') confirmExpand();
      else if (flow === 'add') confirmAddSquad();
      else confirmRecruit();
    }, kind);
    assert.deepEqual(await read(page), after);
    for (const [resource, cost] of Object.entries(costs)) {
      assert.equal(before.res[resource] - after.res[resource], cost, resource);
    }
    if (kind === 'recruit') {
      const newUnits = after.units.filter(u => !before.units.some(old => old.id === u.id));
      assert.deepEqual(newUnits.map(u => u.capacities), [[1500]]);
      assert.equal((after.billet || []).some(bp => bp.genName === fixture.gen), false);
      assert.equal(await page.evaluate(gen => getRetainers(gen), fixture.gen), billetSize);
    } else {
      assert.deepEqual(after.units.find(u => u.id === fixture.id).capacities, kind === 'expand' ? [2500] : [1000, 1500]);
    }
    console.log('PASS ' + kind + (billetSize ? ' with billet' : '') + ' keyboard, limits, cancellation, preview and single settlement');
  } finally {
    await browser.close();
  }
}

(async () => {
  for (const [kind, billetSize] of [['expand'], ['add'], ['recruit'], ['recruit', 800]]) {
    try {
      await run(kind, billetSize);
    } catch (error) {
      console.error('FAIL ' + kind, error);
      process.exitCode = 1;
    }
  }
})();
