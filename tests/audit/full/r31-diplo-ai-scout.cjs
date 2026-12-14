'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

async function main() {
  const { browser, page } = await launchGame('r31-diplo-ai-scout');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.locator('#titleScreen .primary').click();
    await page.locator('[onclick="onScenarioSelect(\'190\')"]').click();
    await page.locator('[onclick="startAs(\'caocao\',\'190\')"]').click();
    const outcomes = await page.evaluate(() => {
      const fid = 'liuyan';
      const official = '张松';
      const post = G.genPost[official];
      const treasury = G.factions[fid].res;
      const cooldowns = G.strategyCD[fid];
      const adjacent = Object.values(G.cities).filter(city => city.fac === fid)
        .flatMap(city => ROAD_ADJ[city.id] ?? []).map(id => G.cities[id])
        .find(city => city?.fac && city.fac !== fid);
      const action = { type: 'scheme_scout', city: adjacent.id };
      const read = () => ({
        gold: treasury.gold,
        cooldown: cooldowns.scout,
        attempts: G._factionSchemeCount[fid] ?? 0,
        reveals: G.scoutReveals.map(({ fid, cityId, expiresAt }) => [fid, cityId, expiresAt]),
        visible: getCityFogLevel(fid, adjacent.id) === FOG_VISIBLE,
      });
      const run = (...actions) => {
        const { executed, skipped, errors } = executeClaudeActions(fid, actions);
        return { executed, skipped, exceptions: errors.filter(error => error.startsWith('ERR:')), state: read() };
      };
      const stage = (gold, appointed, roll) => {
        if (appointed) G.genPost[official] = post;
        else delete G.genPost[official];
        treasury.gold = gold;
        cooldowns.scout = 0;
        G.scoutReveals = [];
        G._factionSchemeCount = {};
        const { q, r } = CITY_MAP[adjacent.id];
        G.fog[fid][hkey(q, r)] = FOG_EXPLORED;
        Math.random = () => roll;
        return { ...read(), inOffice: genHasOffice(official, fid) };
      };
      const originalRandom = Math.random;
      try {
        const ordinaryShort = stage(799, false, 0);
        const blockedOrdinary = run(action);
        stage(800, false, 0.9999);
        const failedOrdinary = run(action);
        const discountedShort = stage(399, true, 0);
        const blockedDiscounted = run(action);
        stage(400, true, 0.9999);
        const failedDiscounted = run(action);
        // Enough for two orders, so the second can only be blocked by the settled attempt.
        stage(800, true, 0);
        const success = run(action, { ...action });
        return { fid, cityId: adjacent.id, turn: G.turn, onRoster: hasFacGen(fid, official), post,
          ordinaryShort, blockedOrdinary, failedOrdinary, discountedShort, blockedDiscounted, failedDiscounted, success };
      } finally {
        Math.random = originalRandom;
        G.genPost[official] = post;
      }
    });

    const state = (gold, cooldown = 0, attempts = 0, reveals = [], visible = false) =>
      ({ gold, cooldown, attempts, reveals, visible });
    const report = (executed, skipped, state) => ({ executed, skipped, exceptions: [], state });
    assert.ok(outcomes.onRoster && outcomes.post);
    assert.deepEqual(outcomes.ordinaryShort, { ...state(799), inOffice: false });
    assert.deepEqual(outcomes.discountedShort, { ...state(399), inOffice: true });
    assert.deepEqual(outcomes.blockedOrdinary, report(0, 1, state(799)));
    assert.deepEqual(outcomes.blockedDiscounted, report(0, 1, state(399)));
    assert.deepEqual(outcomes.failedOrdinary, report(1, 0, state(400, 6, 1)));
    assert.deepEqual(outcomes.failedDiscounted, report(1, 0, state(200, 6, 1)));
    const reveal = [[outcomes.fid, outcomes.cityId, outcomes.turn + 3]];
    assert.deepEqual(outcomes.success, report(1, 1, state(400, 6, 1, reveal, true)));
    assert.deepEqual(errors, []);
    console.log('PASS 190 Liu Yan AI scout ordinary and discounted budgets, refunds, immediate sight and cooldown');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
