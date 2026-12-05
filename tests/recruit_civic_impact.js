'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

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
      await page.reload({ waitUntil: 'domcontentloaded' });
    }
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
