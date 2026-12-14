'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r37-people-faction-offices', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const state = await page.evaluate(() => {
      const fid = 'shu';
      const ruler = getFactionRuler(fid);
      const founder = '赵云';
      const homeCities = Object.values(G.cities).filter(city => city.fac === fid);
      const highPost = ALL_POSTS.find(post => post.tier === 2);
      const lowPost = ALL_POSTS.find(post => post.tier === 3);
      for (const city of homeCities) city.prefect = null;
      G.genPost = {};
      const inspect = () => {
        G.turn++;
        G.genFactionMod[founder] = 0;
        processFactionLoyalty();
        return G.genFactionMod[founder];
      };
      const bare = inspect();
      G.genPost[founder] = lowPost.name;
      const low = inspect();
      G.genPost[founder] = highPost.name;
      const high = inspect();
      delete G.genPost[founder];
      G.genPost[ruler] = highPost.name;
      homeCities[1].prefect = '旧档残留太守';
      const orphaned = inspect();
      homeCities[0].prefect = founder;
      const mixed = inspect();
      const beforeEvent = G.genFactionMod[founder];
      const logs = G.genFactionModLog[founder]?.length ?? 0;
      triggerFactionEvent('unused-audit-event', fid, {});
      const unknown = [G.genFactionMod[founder], G.genFactionModLog[founder]?.length ?? 0];
      const activeFaction = getGenFaction(founder, fid);
      triggerFactionEvent('removePost', fid, { removedFaction: activeFaction });
      const removal = [G.genFactionMod[founder], G.genFactionModLog[founder]?.length ?? 0];
      return { activeFaction, bare, low, high, orphaned, mixed, beforeEvent, logs, unknown, removal };
    });
    assert.equal(state.activeFaction, 'founding');
    assert.equal(state.low, state.bare);
    assert.equal(state.orphaned, state.bare);
    assert.ok(Math.abs(state.high - state.bare - 0.2) < 1e-9);
    assert.ok(Math.abs(state.mixed - state.bare - 0.2) < 1e-9);
    assert.deepEqual(state.unknown, [state.beforeEvent, state.logs]);
    assert.deepEqual(state.removal, [state.beforeEvent - 1, state.logs + 1]);
    consoleCollector.assertClean();
    console.log('PASS faction loyalty distinguishes high posts from low, stale or ruler-held duties');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
