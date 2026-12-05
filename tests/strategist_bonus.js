'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

async function check(scenario, faction, name) {
  const { page, browser } = await launchGame('strategist_bonus');
  try {
    await page.locator('#titleScreen .primary').click();
    await page.locator(`[onclick="onScenarioSelect('${scenario}')"]`).click();
    await page.locator(`[onclick="startAs('${faction}','${scenario}')"]`).click();
    const result = await page.evaluate(({ faction, name }) => {
      if (document.getElementById('tutOverlay')) closeTutorial();
      openStrategistModal();
      const body = document.getElementById('genericModalBody');
      const appoint = Array.from(body.querySelectorAll('button')).find(button =>
        button.getAttribute('onclick').includes("'" + name + "'"));
      appoint.click();
      openStrategistModal();
      return {
        label: body.firstElementChild.children[1].textContent,
        strategist: G.factions[faction].strategist,
        officeBonus: calcPostBuffs(faction).stratRate,
        rate: _strategyRate(faction, 0.5),
      };
    }, { faction, name });
    console.log(scenario, result);
    assert.match(result.label, /\+15\s*个百分点/);
    assert.equal(result.strategist, name);
    assert.equal(result.rate, 0.65 + result.officeBonus);
  } finally {
    await browser.close();
  }
}

(async () => {
  await check('190', 'dongzhuo', '贾诩');
  await check('214', 'wu', '陆逊');
})().catch(error => { console.error(error); process.exitCode = 1; });

