'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

async function readTroopLevels(page, general) {
  return page.evaluate(name => {
    const unit = G.units.find(u => u.squads[0]?.genName === name);
    const squad = unit.squads[0];
    return {
      id: unit.id,
      troops: squad.troops,
      reserves: getRetainers(name),
      level: unit.level,
      effective: getEffectiveSquadLevel(squad, unit.level),
      mobilizing: unit.mobilizingTurns,
    };
  }, general);
}

async function verifyRedeployment(page, city, general) {
  await page.locator('#btnTurn').click();
  await page.waitForFunction(() => G.turn === 2 && !document.getElementById('btnTurn').disabled);
  while (await page.evaluate(() => !!G._pendingEvent || G._eventQueue.length > 0)) {
    const choices = page.locator('#eventModalBody [onclick^="resolveEventChoice"]');
    const postpone = choices.filter({ hasText: '暂缓册封' });
    await choices.first().waitFor();
    await (await postpone.count() ? postpone : choices.first()).click();
  }
  const before = await readTroopLevels(page, general);
  await page.locator(`.mil-unit-row[onclick="onUnitLeftClick('${before.id}',event)"]`).click();
  const stackedUnit = page.locator(`[onclick="onStackPickerSelect('${before.id}',event)"]`);
  if (await stackedUnit.isVisible()) await stackedUnit.click();
  await page.locator(`[onclick="billetUnit('${before.id}')"]`).click();
  await page.locator(`[onclick="_confirmBillet('${before.id}','${city}')"]`).click();
  const pool = await page.evaluate(({ city, general }) => {
    const pool = G.cities[city].billetPool;
    const reserve = pool.findIndex(e => e.genName === general);
    const auxiliary = pool.findIndex(e => !e.genName && e.type === pool[reserve].type);
    G.selUnitId = null;
    handleCityClick(city);
    return { reserve, auxiliary, entries: [pool[reserve], pool[auxiliary]], count: pool.length };
  }, { city, general });
  assert.equal(pool.entries.reduce((total, entry) => total + entry.troops, 0), before.troops);
  await page.locator(`[onclick="openRedeployModal('${city}',${pool.reserve})"]`).click();
  await page.locator(`[onclick="_rdpPickAux(0,${pool.auxiliary})"]`).click();
  await page.locator('[onclick="_confirmRedeploy()"]').click();
  const after = await readTroopLevels(page, general);
  console.log('重编', general, pool.entries[0].type, before, after);
  assert.notEqual(after.id, before.id);
  assert.equal(after.mobilizing, 2);
  assert.deepEqual(
    [after.troops, after.reserves, after.level, after.effective],
    [before.troops, before.reserves, before.level, before.effective],
  );
  assert.equal(await page.evaluate(city => G.cities[city].billetPool.length, city), pool.count - 2);

  await page.evaluate(({ city, general, entries }) => {
    const faction = G.cities[city].fac;
    const state = G.factions[faction];
    G.units = G.units.filter(u => u.fac !== faction);
    getBilletCities(faction).forEach(id => { G.cities[id].billetPool = []; });
    G.cities[city].billetPool = entries;
    setRetainers(general, 0);
    state._aiPlan = null;
    state._aiBudget = { military: 1 };
    aiDoRecruit(faction);
  }, { city, general, entries: pool.entries });
  const ai = await readTroopLevels(page, general);
  console.log('AI 重编', general, ai);
  assert.deepEqual(
    [ai.troops, ai.reserves, ai.level, ai.effective],
    [before.troops, before.reserves, before.level, before.effective],
  );
}

async function main() {
  const { browser, page } = await launchGame('recruit_civic_impact');
  try {
    page.setDefaultTimeout(6000);
    for (const [scenario, faction, city, general] of [
      ['190', 'caocao', 'chenliu', '夏侯渊'],
      ['214', 'shu', 'chengdu', '刘备'],
    ]) {
      await page.locator('#titleScreen .primary').click();
      await page.locator(`[onclick="onScenarioSelect('${scenario}')"]`).click();
      await page.locator(`[onclick="startAs('${faction}','${scenario}')"]`).click();
      await page.evaluate(cityId => {
        if (document.getElementById('tutOverlay')) closeTutorial();
        handleCityClick(cityId);
      }, city);
      await page.locator(`[onclick="openRecruitModal('${city}')"]`).click();
      await page.locator(`[onclick="rmPickGen('main','${general}')"]`).click();
      const preview = await page.locator('.rm-cost-row').filter({ hasText: '民力影响' }).innerText();
      const before = await page.evaluate(id => {
        const { pop, popQuality, morale } = G.cities[id];
        return { pop, popQuality, morale };
      }, city);
      await page.locator('#rmContent [onclick="confirmRecruit()"]').click();
      const actual = await page.evaluate(({ id, name, before }) => {
        const { pop, popQuality, morale } = G.cities[id];
        const unit = G.units.find(u => u.squads[0]?.genName === name);
        return { pop, lossQuality: before.popQuality - popQuality, lossMorale: before.morale - morale, troops: unit?.squads[0]?.maxTroops };
      }, { id: city, name: general, before });
      console.log(scenario, city, preview, actual);
      assert.equal(actual.pop, before.pop);
      assert.equal(actual.troops, 2000);
      assert.match(preview, new RegExp(`质量-${actual.lossQuality.toFixed(1)} · 民心-${actual.lossMorale.toFixed(1)}`));
      await verifyRedeployment(page, city, general);
      await page.reload({ waitUntil: 'domcontentloaded' });
    }
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
