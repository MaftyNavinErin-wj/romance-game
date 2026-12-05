'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

async function startGame(page, faction, scenario) {
  await page.evaluate(({ faction, scenario }) => {
    document.getElementById('titleScreen')?.remove();
    startAs(faction, scenario);
    if (document.getElementById('tutOverlay')) closeTutorial();
  }, { faction, scenario });
}

async function checkWarlordAggregation(page) {
  await startGame(page, 'caocao', '190');
  const result = await page.evaluate(async () => {
    await nextTurn();
    return ['chenliu', 'guandu', 'puyang', 'xuchang'].map(id => {
      const city = G.cities[id];
      return {
        id,
        recorded: city.gentry,
        weighted: _aggregateGentry(city),
        maximum: Math.max(...city.counties.map(county => county.loyalty)),
        level: getGentryLevel(city.gentry).label,
      };
    });
  });
  console.log('#40 190 曹操首旬四城豪族', result);
  const expected = [55.9, 58.9, 56.9, 57.5];
  assert.deepEqual(result.map(city => city.weighted), expected);
  assert.deepEqual(result.map(city => city.recorded), expected);
  assert.ok(result.every(city => city.maximum === 70 && city.level === '中立'));
}

async function checkStageForecast(page) {
  const scenarios = [
    { faction: 'caocao', year: '190', city: 'chenliu', county: '己吾', expected: -0.15 },
    { faction: 'shu', year: '214', city: 'shangyong', county: '房陵', governor: '庞统', expected: 0 },
  ];
  for (const scenario of scenarios) {
    await startGame(page, scenario.faction, scenario.year);
    const result = await page.evaluate(async ({ city, county, governor }) => {
      if (governor) setPrefect(city, governor);
      const countyIndex = G.cities[city].counties.findIndex(c => c.name === county);
      const readLoyalty = () => G.cities[city].counties[countyIndex].loyalty;
      const before = readLoyalty();
      showCountyTip({ stopPropagation() {}, clientX: 100, clientY: 100 }, city, countyIndex);
      const row = [...document.querySelectorAll('#bdTip .bd-row')].find(element => element.textContent.startsWith('净变化/旬'));
      const predicted = Number(row.lastElementChild.textContent);
      await nextTurn();
      return { before, predicted, actual: readLoyalty() };
    }, scenario);
    console.log('#41 属县下一旬预估与实际', scenario, result);
    assert.equal(Math.round((result.actual - result.before) * 100) / 100, scenario.expected);
    assert.equal(result.predicted, scenario.expected);
  }
}

async function main() {
  const { browser, page } = await launchGame('county_regression');
  try {
    await checkWarlordAggregation(page);
    await checkStageForecast(page);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });