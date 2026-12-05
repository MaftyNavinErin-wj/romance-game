'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

async function readScenario(page, scenario) {
  await page.locator('#titleScreen .primary').click();
  await page.locator(`[onclick="onScenarioSelect('${scenario}')"]`).click();
  const start = page.locator('#factionSelectOverlay [onclick^="startAs("]').first();
  await start.click();
  return page.evaluate(scenarioId => getScenarioFactions().map(fid => {
    const configured = SCENARIOS[scenarioId].factions[fid].aiPersonality;
    const { highestThreat, maxDeployRatio } = _aiGetThreatMatrix(fid);
    const baseRatio = 0.90 - (highestThreat / (highestThreat + 5)) * 0.5;
    return {
      fid,
      maxDeployRatio,
      expectedRatio: Math.max(0.25, Math.min(0.90, baseRatio + configured.deployBias)),
      active: typeof getAiPersonality === 'function' ? getAiPersonality(fid) : AI_PERSONALITY[fid] || AI_PERSONALITY.wei,
      configured,
    };
  }), scenario);
}

async function main() {
  const { browser, page } = await launchGame('scenario_ai_personality');
  try {
    const cases = [await readScenario(page, '214')];
    await page.reload({ waitUntil: 'domcontentloaded' });
    cases.push(await readScenario(page, '190'));
    for (const [i, factions] of cases.entries()) {
      const scenario = ['214', '190'][i];
      console.log(scenario, factions.map(f => `${f.fid} ${f.active.atkThreshold}/${f.active.deployBias}`).join(', '));
      assert.equal(factions.length, scenario === '190' ? 14 : 4);
      for (const { fid, active, configured, maxDeployRatio, expectedRatio } of factions) {
        assert.deepEqual(active, configured, `${scenario} ${fid} personality`);
        assert.equal(maxDeployRatio, expectedRatio, `${scenario} ${fid} troop deployment`);
      }
    }
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
