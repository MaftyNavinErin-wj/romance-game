'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r37-people-faction-tooltip-repro', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const state = await page.evaluate(() => {
      const fid = 'shu';
      const founder = '赵云';
      const ruler = getFactionRuler(fid);
      const cities = Object.values(G.cities).filter(city => city.fac === fid);
      for (const city of cities) city.prefect = null;
      G.genPost = {};
      cities[0].prefect = founder;
      const inspect = () => {
        G.turn++;
        G.genFactionMod[founder] = 0;
        processFactionLoyalty();
        showFacModBreakdown(new MouseEvent('mousemove'), founder, fid);
        return { settled: G.genFactionMod[founder], shown: document.getElementById('bdTip').textContent.includes('本派系占据高位') };
      };
      const clean = inspect();

      // Restore a stale prefect name and a ruler's old high office through the save format.
      const serialized = JSON.parse(_serializeG());
      serialized.cities[cities[1].id].prefect = '旧档残留太守';
      serialized.genPost[ruler] = ALL_POSTS.find(post => post.tier === 2).name;
      _deserializeG(JSON.stringify(serialized));
      return { clean, stale: inspect(), restored: [G.cities[cities[1].id].prefect, G.genPost[ruler] ?? null] };
    });
    consoleCollector.assertClean();
    assert.deepEqual(state.clean, {settled: 0.2, shown: true});
    assert.deepEqual(state.stale, state.clean, JSON.stringify(state));
    console.log('PASS faction tooltip agrees with turn settlement after restoring stale duties');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
