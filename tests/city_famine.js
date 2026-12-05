'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

async function startGame(page, faction, scenario) {
  await page.evaluate(({ faction, scenario }) => {
    startAs(faction, scenario);
    if (document.getElementById('tutOverlay')) closeTutorial();
  }, { faction, scenario });
}

async function checkStockBoundaries(page) {
  const outcomes = await page.evaluate(() => {
    const openingCity = G.cities.guandu;
    const gap = -getCityFoodNet(openingCity);
    const cities = [gap, gap + 0.001, 1, 0].map(storage => ({ ...openingCity, storage }));
    const deficitRatios = cities.map(city => processCityFood(city));
    return cities.map((city, index) => {
      processPop(city, deficitRatios[index]);
      return { storage: city.storage, pop: city.pop };
    });
  });

  console.log('190 官渡（刚好、多 0.001 石、留 1 石、零库存）', outcomes);
  assert.deepEqual(outcomes.map(city => city.pop), [125039, 125039, 122612, 122509]);
  const [exact, surplus, partial, empty] = outcomes;
  assert.deepEqual([exact.storage, partial.storage, empty.storage], [0, 0, 0]);
  assert.ok(Math.abs(surplus.storage - 0.00095) < 1e-9);
}

async function checkReloadAndNormalTurn(page) {
  const outcome = await page.evaluate(async () => {
    G.cities.guandu.storage = -getCityFoodNet(G.cities.guandu);
    const saved = await saveToSlot(1);
    G.cities.guandu.storage = 0;
    const loaded = await loadFromSlot(1);
    const beforeTurn = G.turn;
    await nextTurn();
    return { saved, loaded, beforeTurn, afterTurn: G.turn, pop: G.cities.guandu.pop };
  });

  console.log('190 官渡新档读回后正常推进', outcome);
  assert.equal(outcome.saved, true);
  assert.equal(outcome.loaded, true);
  assert.equal(outcome.afterTurn, outcome.beforeTurn + 1);
  assert.equal(outcome.pop, 125039);
}

async function checkFastForward(page) {
  const result = await page.evaluate(async () => {
    const observations = [];
    const startTurn = G.turn;
    const food = processCityFood;
    const population = processPop;
    processCityFood = city => {
      if (city.id === 'hanzhong') city.storage = G.turn === startTurn + 1 ? 0 : -getCityFoodNet(city);
      if (city.id === 'bazhong') city.storage = -getCityFoodNet(city);
      return food(city);
    };
    processPop = (city, deficitRatio) => {
      const before = city.pop;
      population(city, deficitRatio);
      if (city.id === 'hanzhong' || city.id === 'bazhong') {
        observations.push({ id: city.id, turn: G.turn, before, after: city.pop, storage: city.storage });
      }
    };
    try {
      await fastForwardTurns(2);
    } finally {
      processCityFood = food;
      processPop = population;
    }
    return { startTurn, endTurn: G.turn, observations };
  });

  console.log('214 蜀汉快进两旬（汉中由缺粮转为刚好吃完，巴中两旬都刚好吃完）', result);
  assert.equal(result.endTurn, result.startTurn + 2);
  const hanzhong = result.observations.filter(city => city.id === 'hanzhong');
  const bazhong = result.observations.filter(city => city.id === 'bazhong');
  assert.equal(hanzhong.length, 2);
  assert.equal(bazhong.length, 2);
  assert.equal(hanzhong[0].after, 171844);
  assert.ok(hanzhong[1].after > hanzhong[1].before);
  assert.ok(bazhong.every(city => city.after > city.before));
  assert.ok(result.observations.every(city => city.storage === 0));
}

async function main() {
  const { browser, page, consoleCollector } = await launchGame('city_famine');
  try {
    await startGame(page, 'caocao', '190');
    await checkStockBoundaries(page);
    await checkReloadAndNormalTurn(page);
    await startGame(page, 'shu', '214');
    await checkFastForward(page);
    // 离线环境的远程字体请求失败不影响游戏逻辑。
    const fontLoadError = '[console.error] Failed to load resource: net::ERR_NAME_NOT_RESOLVED';
    assert.deepEqual(consoleCollector.issues.filter(issue => issue !== fontLoadError), []);
    console.log('[city-famine] PASS');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
