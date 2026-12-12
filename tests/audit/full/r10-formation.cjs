'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r10-formation');
  const action = handler => page.locator(`[onclick="${handler}"]:visible`).first();
  const click = handler => action(handler).click();
  const read = () => page.evaluate(() => {
    const { origin, name } = window.formationAudit;
    const city = G.cities.chengdu;
    return {
      resources: { ...G.factions.shu.res }, population: city.pop, quality: city.popQuality,
      morale: city.morale, recruited: !!city.recruitedThisTurn, units: G.units.length,
      billet: G.cities[origin].billetPool.length, retainer: getRetainers(name),
    };
  });
  try {
    page.setDefaultTimeout(5000);
    await start214ShuViaClicks(page);
    const fixture = await page.evaluate(() => {
      const city = G.cities.chengdu;
      const names = G.generals.shu.filter(g => !getDeployedGens('shu').has(g.name) &&
        !Object.values(G.cities).some(c => c.prefect === g.name) && g.role !== 'ruler')
        .map(g => g.name);
      const main = names.find(name => GEN_CLASS[name]?.length > 1 && !getRetainers(name));
      const [sub, other] = names.filter(name => name !== main && !getRetainers(name));
      const distance = cid => hexDist(CITY_MAP.chengdu.q, CITY_MAP.chengdu.r, CITY_MAP[cid].q, CITY_MAP[cid].r);
      const origin = Object.keys(G.cities).find(cid => G.cities[cid].fac === 'shu' && distance(cid) > 5);
      for (const c of Object.values(G.cities)) c.billetPool = (c.billetPool || []).filter(entry => ![main, sub, other].includes(entry.genName));
      G.cities[origin].billetPool.push({ genName: sub, type: 'archer', troops: 900 });
      Object.assign(G.factions.shu.res, { gold: 9000, iron: 9000, wood: 9000, horses: 9000 });
      window.formationAudit = { origin, name: sub };
      selCity(city.id);
      return { main, sub, other, delay: 1 + Math.ceil((distance(origin) - 5) / 5) };
    });
    const original = await read();
    const recruit = page.locator('#recruitModal');
    await click("openRecruitModal('chengdu')");
    await click(`rmPickGen('main','${fixture.main}')`);
    await recruit.locator('[onclick^="_rmSetClass(\'main\'"]').last().click();
    const chosenClass = await page.evaluate(() => _rm.mainClass);
    const checkbox = slot => recruit.locator(`[onclick="rmEditSlot('${slot}')"] input[type=checkbox]`);
    await click("rmPickType('main','light')");
    await click("rmPickType('main','heavy')");
    await checkbox('sub1').click();
    await click(`rmPickGen('sub1','${fixture.sub}')`);
    assert.equal(await recruit.locator('input.rm-num-input').inputValue(), '900');
    assert.match(await recruit.locator('.rm-troop-card.sel').innerText(), /部曲/);
    assert.equal(await action("rmPickType('sub1','light')").count(), 0);
    await click("rmAdjTroops('sub1',-500)");
    assert.equal(await recruit.locator('input.rm-num-input').inputValue(), '900');
    await checkbox('sub2').click();
    assert.equal(await action('confirmRecruit()').count(), 0);
    await click(`rmPickGen('sub2','${fixture.other}')`);
    await click("rmPickType('sub2','light')");
    await checkbox('sub2').click();
    assert.equal(await action('confirmRecruit()').count(), 1);
    await click('closeRecruitModal()');
    await recruit.waitFor({ state: 'hidden' });
    assert.deepEqual(await read(), original);

    await click("openRecruitModal('chengdu')");
    await click(`rmPickGen('main','${fixture.main}')`);
    await recruit.locator('[onclick^="_rmSetClass(\'main\'"]').last().click();
    await click("rmPickType('main','heavy')");
    await checkbox('sub1').click();
    await click(`rmPickGen('sub1','${fixture.sub}')`);
    const preview = await recruit.locator('.rm-cost-bar').innerText();
    const costs = await page.evaluate(() => ({
      gold: calcRecruitCost('shu', 'chengdu', 2000, 1), ...calcSlotMatCost('heavy', 2000),
      quality: calcRecruitPopQuality(G.cities.chengdu, 2000 / G.cities.chengdu.pop),
    }));
    assert.match(preview, /2,900\/15000/);
    assert.match(preview, new RegExp('整备' + fixture.delay + '旬'));
    assert.ok(preview.includes(costs.gold.toLocaleString('en-US') + '/'));
    await click('confirmRecruit()');
    await recruit.waitFor({ state: 'hidden' });
    const settled = await read();
    for (const key of ['gold', 'wood', 'iron', 'horses']) {
      assert.equal(original.resources[key] - settled.resources[key], costs[key] ?? 0, key);
    }
    assert.equal(settled.population, original.population);
    assert.equal(settled.quality, costs.quality);
    assert.equal(settled.morale, original.morale - 2000 / original.population * 120);
    assert.equal(settled.recruited, true);
    assert.equal(settled.units, original.units + 1);
    assert.equal(settled.billet, original.billet - 1);
    assert.equal(settled.retainer, 900);
    const unit = await page.evaluate(() => {
      const unit = G.units.at(-1);
      return { delay: unit.mobilizingTurns, ap: unit._apRemaining,
        squads: unit.squads.map(s => [s.genName, s.type, s.maxTroops, s._classChoice ?? null]) };
    });
    assert.equal(unit.delay, fixture.delay);
    assert.equal(unit.ap, 0);
    assert.deepEqual(unit.squads[0], [fixture.main, 'heavy', 2000, chosenClass]);
    assert.deepEqual(unit.squads[1].slice(0, 3), [fixture.sub, 'archer', 900]);
    // Prepare a fully mustered garrison to reach the add-squad entry without advancing AI turns.
    const garrison = await page.evaluate(() => {
      const unit = G.units.at(-1);
      unit.status = 'garrison';
      ({ q: unit.hq, r: unit.hr } = CITY_MAP.chengdu);
      unit.mobilizingTurns = 0;
      for (const squad of unit.squads) {
        squad.troops = squad.maxTroops;
        squad._musterTarget = squad._mustered = null;
      }
      renderAll();
      return unit.id;
    });
    await page.locator(`#rightContent [onclick="onUnitLeftClick('${garrison}',event)"]`).click();
    await click(`onStackPickerSelect('${garrison}',event)`);
    const modal = page.locator('#addSquadModal');
    await click(`openAddSquadModal('${garrison}')`);
    await click(`asPickGen('${fixture.other}')`);
    await click("asPickType('light')");
    await click("asPickType('cavalry')");
    await click('asAdjTroops(500)');
    assert.equal(await modal.locator('input.rm-num-input').inputValue(), '2500');
    await click('asAdjTroops(-500)');
    assert.equal(await modal.locator('input.rm-num-input').inputValue(), '2000');
    await click('closeAddSquadModal()');
    assert.deepEqual(await read(), settled);
    await click(`openAddSquadModal('${garrison}')`);
    await click(`asPickGen('${fixture.other}')`);
    await click("asPickType('cavalry')");
    const addCosts = await page.evaluate(() => ({
      gold: calcRecruitCost('shu', 'chengdu', 2000, 1), ...calcSlotMatCost('cavalry', 2000),
    }));
    assert.equal(await modal.locator('.rm-cost-ok').first().innerText(), addCosts.gold.toLocaleString('en-US'));
    await click('confirmAddSquad()');
    await modal.waitFor({ state: 'hidden' });
    const added = await read();
    for (const key of ['gold', 'wood', 'iron', 'horses']) {
      assert.equal(settled.resources[key] - added.resources[key], addCosts[key] ?? 0, key);
    }
    assert.equal(added.units, settled.units);
    assert.deepEqual(await page.evaluate(() => {
      const unit = G.units.at(-1);
      const squad = unit.squads[2];
      return [unit.squads.length, squad.genName, squad.type, squad.maxTroops, unit.mobilizingTurns, unit._apRemaining];
    }), [3, fixture.other, 'cavalry', 2000, 1, 0]);
    assert.equal(await action(`openAddSquadModal('${garrison}')`).count(), 0);
    console.log('PASS add squad: troop switches, count steps, cancellation, costs and three-squad limit');
    console.log('PASS recruitment slot and class switches, incomplete slot, mixed formation cancellation and cross-city retainer settlement');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });







