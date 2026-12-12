'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r13-tradepost-parity', context => context.route('https://fonts.googleapis.com/**', route =>
    route.fulfill({ contentType: 'text/css', body: '' })));
  try {
    const result = await page.evaluate(() => {
      startAs('wei', '214');
      const fac = G.factions.wei;
      const cities = Object.values(G.cities).filter(city => city.fac === 'wei');
      const eligible = cities.find(city => _canBuildTradePost(city.id) && !city.tags.includes('_tradepost'));
      const ineligible = cities.find(city => !_canBuildTradePost(city.id));
      G.units = [];
      for (const city of cities) city.buildQueue = Array.from({ length: 4 }, () => ({ id: 'farm', turnsLeft: 2 }));

      const prepare = city => {
        const slots = getCityStats(city.tags).slots;
        const maxed = Object.keys(BLDS).filter(id => id !== 'tradepost').slice(0, slots - 1);
        city.buildings = Object.fromEntries(maxed.map(id => [id, 3]));
        city.buildings.tradepost = 1;
        city.buildQueue = [];
        fac._aiBudget = { build: 1800 };
        Object.assign(fac.res, { gold: 1800, wood: 1000 });
        G.selCity = city.id;
        renderCityTab(document.getElementById('rightContent'));
      };
      const read = city => [fac.res.gold, fac.res.wood,
        city.buildQueue.map(({ id, targetLevel, turnsLeft }) => [id, targetLevel, turnsLeft])];

      function compare(city) {
        const selector = `[onclick="buildBld('${city.id}','tradepost')"]`;
        prepare(city);
        const modelOffers = getGameState('wei').cities.find(c => c.id === city.id).can.split(',').includes('tradepost');
        const modelSummary = _buildConstraints('wei');
        const response = executeClaudeActions('wei', [{ type: 'build', city: city.id, building: 'tradepost' }]);
        const model = { executed: response.executed, skipped: response.skipped, state: read(city) };
        prepare(city);
        const button = document.querySelector(selector);
        const displayed = !!button;
        if (button) button.click();
        const player = { displayed, state: read(city) };
        prepare(city);
        aiDoBuild('wei');
        const local = { state: read(city), budget: fac._aiBudget.build };
        city.buildQueue = Array.from({ length: 4 }, () => ({ id: 'farm', turnsLeft: 2 }));
        return { id: city.id, tags: city.tags, modelOffers, modelSummary, model, player, local };
      }
      return { eligible: compare(eligible), ineligible: compare(ineligible),
        prompts: [_tacticalSystemPrompt('wei'), _claudeSystemPrompt('wei')].map(prompt => prompt.includes('tradepost')) };
    });

    const untouched = [1800, 1000, []];
    const ordered = [0, 0, [['tradepost', 2, 4]]];
    assert.equal(result.eligible.tags.includes('_tradepost'), false);
    assert.deepEqual(result.eligible.player, { displayed: true, state: ordered });
    assert.deepEqual(result.eligible.local, { state: ordered, budget: 0 });
    assert.deepEqual(result.prompts, [true, true]);
    assert.equal(result.eligible.modelOffers, true);
    assert.ok(result.eligible.modelSummary.includes('1城可建造'));
    assert.deepEqual(result.eligible.model, { executed: 1, skipped: 0, state: ordered });
    assert.deepEqual(result.ineligible.player, { displayed: false, state: untouched });
    assert.deepEqual(result.ineligible.local, { state: untouched, budget: 1800 });
    assert.equal(result.ineligible.modelOffers, false);
    assert.ok(result.ineligible.modelSummary.some(line => line.startsWith('当前无城可建造')));
    assert.deepEqual(result.ineligible.model, { executed: 0, skipped: 1, state: untouched });
    consoleCollector.assertClean();
    console.log(JSON.stringify(result));
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
