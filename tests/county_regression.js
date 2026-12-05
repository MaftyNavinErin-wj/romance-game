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

async function main() {
  const { browser, page } = await launchGame('county_regression');
  try {
    await checkWarlordAggregation(page);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });