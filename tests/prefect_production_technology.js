'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

async function checkScenario(page, scenario, faction, cityId, prefect) {
  const rows = await page.evaluate(async ({ scenario, faction, cityId, prefect }) => {
    startAs(faction, scenario);
    if (document.getElementById('tutOverlay')) closeTutorial();
    const city = G.cities[cityId];
    const tech = G.factions[faction]._tech;
    city.prefect = null;
    const evt = new MouseEvent('mouseover');
    const tip = document.getElementById('bdTip');

    const rows = [];
    for (const appointee of [null, prefect, null]) {
      if (!appointee && city.prefect) {
        window.__visualSetFF(true);
        try {
          await nextTurn();
        } finally {
          window.__visualSetFF(false);
        }
      }
      // 隔离测量城市，推进时触发的任命不会影响势力对照。
      for (const owned of Object.values(G.cities)) {
        if (owned.fac === faction && owned !== city) owned.prefect = null;
      }
      setPrefect(cityId, appointee);
      const outcomes = [false, true].map(researched => {
        if (researched) tech.researched.add('pol4');
        else tech.researched.delete('pol4');
        delete _techEffectCache[faction];
        const { gold } = getCityProd(city);
        showBreakdown(evt, 'gold', cityId);
        const cityBonus = tip.textContent.includes('明镜高悬');
        const cityGold = tip.textContent.includes(`= ${fmt(gold)}/旬`);
        showFacBreakdown(evt, 'gold', faction);
        return { gold, cityBonus, cityGold, factionBonus: tip.textContent.includes('明镜高悬') };
      });
      rows.push({ prefect: city.prefect, outcomes });
    }
    return rows;
  }, { scenario, faction, cityId, prefect });
  console.log(scenario, cityId, JSON.stringify(rows));
  return rows;
}

function checkEligibility(rows, prefect) {
  assert.deepEqual(rows.map(row => row.prefect), [null, prefect, null]);
  assert.ok(rows.every(row => row.outcomes.every(result => result.cityGold)));
  assert.deepEqual(rows.map(row => row.outcomes.map(result => result.cityBonus)), [[false, false], [false, true], [false, false]]);
  assert.deepEqual(rows.map(row => row.outcomes.map(result => result.factionBonus)), [[false, false], [false, true], [false, false]]);
  const goldDifferences = rows.map(({ outcomes: [base, researched] }) => researched.gold - base.gold);
  assert.equal(goldDifferences[0], 0);
  assert.ok(goldDifferences[1] > 0);
  assert.equal(goldDifferences[2], 0);
}

async function main() {
  const { browser, page } = await launchGame('prefect_production_technology');
  try {
    const early = await checkScenario(page, '190', 'caocao', 'chenliu', '戏志才');
    const late = await checkScenario(page, '214', 'wei', 'xuchang', '陈群');
    checkEligibility(early, '戏志才');
    checkEligibility(late, '陈群');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
