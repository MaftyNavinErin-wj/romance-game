'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

async function checkScenario(page, scenario, faction, cityId, expected) {
  const rows = await page.evaluate(({ scenario, faction, cityId }) => {
    startAs(faction, scenario);
    if (document.getElementById('tutOverlay')) closeTutorial();
    const city = G.cities[cityId];
    const tech = G.factions[faction]._tech;
    return [150000, 150001, 200000].map(pop => {
      city.pop = pop;
      const outcomes = [false, true].map(researched => {
        if (researched) tech.researched.add('econ8');
        else tech.researched.delete('econ8');
        delete _techEffectCache[faction];
        showBreakdown(new MouseEvent('mouseover'), 'food', cityId);
        const tip = document.getElementById('bdTip');
        const bonus = [...tip.querySelectorAll('.bd-row')].find(row => row.textContent.includes('屯田制'));
        const output = getCityProd(city).food;
        const initialStock = city.storage;
        const consumption = getCityFoodCost(city).total;
        const spoilage = SPOIL_RATES[city.buildings.granary || 0];
        processCityFood(city);
        const harvested = Math.round(city.storage / (1 - spoilage) - initialStock + consumption);
        city.storage = initialStock;
        return { output, harvested, displayed: tip.textContent.includes(`= ${fmt(harvested)} 石`), bonus: bonus?.textContent || '' };
      });
      return { pop, outcomes };
    });
  }, { scenario, faction, cityId });
  console.log(scenario, cityId, JSON.stringify(rows));
  return { rows, expected };
}

function assertScenario({ rows, expected }) {
  const [base, researched] = rows[0].outcomes;
  assert.equal(researched.output, base.output);
  assert.ok(rows.every(row => row.outcomes.every(result => result.displayed)));
  assert.ok(rows.every(row => row.outcomes[0].bonus === ''));
  assert.equal(rows[0].outcomes[1].bonus, '');
  assert.ok(rows[1].outcomes[1].output > rows[1].outcomes[0].output);
  assert.match(rows[1].outcomes[1].bonus, /×1\.10/);
  assert.match(rows[2].outcomes[1].bonus, /×1\.10/);
  assert.deepEqual(rows[2].outcomes.map(r => r.output), expected);
}

async function main() {
  const { browser, page } = await launchGame('big_city_food_technology');
  try {
    const early = await checkScenario(page, '190', 'caocao', 'chenliu', [262, 288]);
    const late = await checkScenario(page, '214', 'wei', 'xuchang', [226, 248]);
    assertScenario(early);
    assertScenario(late);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
