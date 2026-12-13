'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r22-office-order-guards', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const state = await page.evaluate(() => {
      const fid = 'shu';
      const [gentry, humble] = ['gentry', 'humble'].map(origin => G.generals[fid].find(g =>
        g.role !== 'ruler' && GEN_TAGS[g.name]?.origin === origin));
      const city = G.cities.chengdu;
      const [civil, military] = ['civ', 'mil'].map(track => ALL_POSTS.find(p => p.track === track && p.tier === 3));
      const faction = G.factions[fid];
      G.turn = 35;
      G.genPost = undefined;
      G.genMerit = undefined;
      for (const gen of [gentry, humble]) {
        G.genLoyalty[gen.name] = 99;
        G.loyaltyAccum[gen.name] = 99.2;
      }
      const account = () => ({
        post: [gentry, humble].map(g => G.genPost?.[g.name] ?? null),
        salary: calcPostSalary(fid),
        loyalty: [gentry, humble].map(g => [G.genLoyalty[g.name], G.loyaltyAccum[g.name]]),
        power: faction.ethos.power,
      });
      const issue = (type, action) => executeClaudeActions(fid, [{ type, ...action }]).executed;
      const office = general => ({ general, post: civil.name });
      const restored = getFacPosts(fid);
      const initial = account();
      const bad = [
        issue('appoint_post', { general: gentry.name }),
        issue('appoint_post', office(G.generals.wei[0].name)),
        issue('appoint_post', { general: gentry.name, post: 'stale title' }),
        issue('dismiss_post', { general: gentry.name }),
        appointGenPost(gentry.name, 'stale title', fid),
        dismissGenPost(gentry.name, fid),
      ];
      addMerit(gentry.name, 100);
      addMerit(humble.name, 100);
      const beforeGood = account();
      const good = [
        issue('appoint_post', office(gentry.name)),
        issue('appoint_post', { general: humble.name, post: military.name }),
      ];
      const afterGood = account();
      const rejects = [
        issue('appoint_post', office(gentry.name)),
        issue('dismiss_post', { general: humble.name }),
        issue('set_prefect', { city: city.id, general: gentry.name }),
      ];
      const afterRejects = account();
      G.turn++;
      const accepted = issue('dismiss_post', { general: gentry.name });
      const rejectedAgain = issue('dismiss_post', { general: gentry.name });
      const final = account();
      const actualRuler = getFactionRuler(fid);
      const offices = [genHasOffice(actualRuler), genHasOffice('absent'), getFactionRuler(null)];
      const foreign = G.generals.wei.find(g => g.role !== 'ruler' && !G.genPost[g.name]);
      delete G.genLoyalty[foreign.name];
      delete G.loyaltyAccum[foreign.name];
      const appointSparse = appointGenPost(foreign.name, military.name, 'wei');
      const blockedSparse = dismissGenPost(foreign.name, 'wei');
      G.turn++;
      const dismissSparse = dismissGenPost(foreign.name, 'wei');
      const sparseLoyalty = [Object.hasOwn(G.genLoyalty, foreign.name), Object.hasOwn(G.loyaltyAccum, foreign.name)];
      const previousRulers = G.factionRulers;
      G.factionRulers = undefined;
      setFactionRuler(null, foreign.name);
      const invalidRulerWrite = G.factionRulers ?? null;
      setFactionRuler(fid, actualRuler);
      const restoredRulers = { ...G.factionRulers };
      G.factionRulers = previousRulers;
      return { restored, initial, beforeGood, bad, good, afterGood, rejects, afterRejects, accepted, rejectedAgain, final,
        offices, officesNamed: [civil.name, military.name], salaries: [civil.salary, military.salary],
        appointSparse, blockedSparse, dismissSparse, sparseLoyalty, invalidRulerWrite, restoredRulers, actualRuler };
    });
    assert.deepEqual(state.restored, []);
    assert.deepEqual(state.bad, [0, 0, 0, 0, false, false]);
    assert.deepEqual(state.initial, state.beforeGood);
    assert.deepEqual(state.good, [1, 1]);
    assert.deepEqual(state.afterGood.post, state.officesNamed);
    assert.equal(state.afterGood.salary, state.salaries[0] + state.salaries[1]);
    assert.deepEqual(state.afterGood.loyalty, [[100, 100], [100, 100]]);
    assert.deepEqual(state.rejects, [0, 0, 0]);
    assert.deepEqual(state.afterRejects, state.afterGood);
    assert.deepEqual([state.accepted, state.rejectedAgain], [1, 0]);
    assert.deepEqual(state.final.post, [null, state.officesNamed[1]]);
    assert.equal(state.final.salary, state.salaries[1]);
    assert.deepEqual(state.final.loyalty, [[97, 97], [100, 100]]);
    assert.ok(state.final.power > state.afterGood.power);
    assert.deepEqual(state.offices, [true, false, null]);
    assert.deepEqual([state.appointSparse, state.blockedSparse, state.dismissSparse], [true, false, true]);
    assert.deepEqual(state.sparseLoyalty, [false, false]);
    assert.equal(state.invalidRulerWrite, null);
    assert.deepEqual(state.restoredRulers, { shu: state.actualRuler });
    console.log('PASS office order validation, salary and cross-role appointment side effects');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
