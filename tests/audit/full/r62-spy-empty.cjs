'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r62-spy-empty', context =>
    context.route(/^https?:\/\//, route => route.abort()));
  try {
    await start214ShuViaClicks(page);
    const result = await page.evaluate(() => {
      Math.random = () => 0;
      for (const city of Object.values(G.cities)) if (city.fac === 'nanman') city.fac = 'shu';
      G.units = G.units.filter(unit => unit.fac !== 'nanman');
      checkElimination();
      const roster = G.generals.nanman.map(gen => gen.role);
      const funds = fid => {
        G.factions[fid].res.gold = 2500;
        G.strategyCD[fid].spy = 0;
      };
      const state = fid => [G.factions[fid].res.gold, G.strategyCD[fid].spy,
        G._factionSchemeCount?.[fid] ?? 0];
      G._factionSchemeCount = {};
      funds('shu');
      const panel = document.createElement('section');
      document.body.append(panel);
      renderSchemeTab(panel);
      const select = panel.querySelector('#spy-gen-nanman');
      const button = select.parentElement.querySelector('button');
      const disabled = button.disabled;
      button.click();
      const click = state('shu');
      panel.remove();

      // The action from a previously rendered panel can still be called after elimination.
      funds('shu');
      G._factionSchemeCount = {};
      stratSpy('nanman', select.value);
      const stale = state('shu');

      funds('wei');
      G._factionSchemeCount = {};
      const { executed, skipped } = executeClaudeActions('wei',
        [{ type: 'scheme_spy', target: 'nanman' }]);
      return { roster, disabled, click, stale, ai: [executed, skipped, ...state('wei')] };
    });
    assert.deepEqual(result, {
      roster: ['ruler'], disabled: true, click: [2500, 0, 0], stale: [2500, 0, 0],
      ai: [0, 1, 2500, 0, 0],
    });
    console.log('PASS spy with no eligible target cannot spend gold or start cooldown');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
