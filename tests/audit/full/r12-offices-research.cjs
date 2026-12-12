'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function checkOfficeLimits(page) {
  const state = await page.evaluate(() => {
    const fid = 'shu';
    const [first, second, third, fourth] = G.generals[fid].filter(g => g.role !== 'ruler');
    const offices = ALL_POSTS.filter(p => p.tier === 2 && p.track === 'mil');
    const major = ALL_POSTS.find(p => p.tier === 1 && p.track === 'mil');
    const candidates = [first, second, third, fourth];
    const give = count => Object.values(G.cities).forEach((city, i) => { city.fac = i < count ? fid : 'wei'; });
    const run = (gen, post) => {
      const { executed, skipped } = executeClaudeActions(fid, [{ type: 'appoint_post', general: gen.name, post: post.name }]);
      return [executed, skipped];
    };
    G.genPost = {};
    G.turn = 40;
    for (const [i, gen] of candidates.entries()) {
      G.genMerit[gen.name] = 70 + i;
      G.genLoyalty[gen.name] = G.loyaltyAccum[gen.name] = i === 0 ? 0 : 80;
      gen.com = 80;
    }
    give(10);
    setFactionIdentity(fid, 'stage', 'warlord');
    const warlord = getPostSlots(fid).mil;
    const blockedMajor = run(fourth, major);
    setFactionIdentity(fid, 'stage', 'regional');
    const regional = getPostSlots(fid).mil;
    const assigned = candidates.slice(0, 3).map((gen, i) => run(gen, offices[i]));
    const full = run(fourth, offices[3] || offices[0]);
    setFactionIdentity(fid, 'stage', 'regime');
    const regime = getPostSlots(fid).mil;
    const majorAssigned = run(fourth, major);
    const salaryBefore = calcPostSalary(fid);
    // Losing the city drops the available tier-2 appointments from three to two.
    give(5);
    G.genLoyalty[first.name] = G.loyaltyAccum[first.name] = 2;
    checkPostDowngrade(fid);
    return {
      warlord, regional, regime, blockedMajor, assigned, full, majorAssigned, salaryBefore,
      remaining: candidates.map(gen => !!getGenPostDef(gen.name)),
      removed: [G.genLoyalty[first.name], G.loyaltyAccum[first.name]],
      kept: [second, third, fourth].map(gen => G.genLoyalty[gen.name]),
      salaryAfter: calcPostSalary(fid),
    };
  });
  assert.deepEqual([state.warlord, state.regional, state.regime], [[2, 1, 0], [5, 3, 0], [6, 4, 1]]);
  assert.deepEqual(state.blockedMajor, [0, 1]);
  assert.deepEqual(state.assigned, [[1, 0], [1, 0], [1, 0]]);
  assert.deepEqual(state.full, [0, 1]);
  assert.deepEqual(state.majorAssigned, [1, 0]);
  assert.equal(state.salaryBefore, 140);
  assert.deepEqual(state.remaining, [false, true, true, true]);
  assert.deepEqual(state.removed, [0, 0]);
  assert.deepEqual(state.kept, [88, 88, 88]);
  assert.equal(state.salaryAfter, 110);
  return state;
}

async function checkResearch(page) {
  const state = await page.evaluate(() => {
    const fid = 'shu';
    const host = G.generals[fid].find(g => g.role !== 'ruler'
      && !_genDeployed(g.name, fid) && !Object.values(G.cities).some(c => c.fac === fid && c.prefect === g.name));
    const ordinary = G.generals.wei.find(g => g.role !== 'ruler' && !getGenMeta(g.name).values?.includes('\u6295\u673a'));
    const tech = G.factions[fid]._tech;
    const run = (id, name = host.name) => {
      const { executed, skipped } = executeClaudeActions(fid, [{ type: 'research', general: name, tech: id }]);
      return [executed, skipped];
    };
    G.turn = 40;
    G.genJoinTurn[ordinary.name] = 0;
    G.genLoyalty[ordinary.name] = 45;
    G.factions.wu._tech.researched = new Set();
    G.factions.wei._tech.researched = new Set(['pol7']);
    tech.researched = new Set();
    tech.current = null;
    G.factions[fid].res.gold = 2000;
    host.cha = 80;
    const badId = run('none');
    const noPrereq = run('pol7');
    tech.researched.add('pol5');
    const foreign = run('pol7', ordinary.name);
    G.factions[fid].res.gold--;
    const tooPoor = run('pol7');
    G.factions[fid].res.gold++;
    const warm = getTechEffect(fid, 'poachThreshold');
    const thresholdBefore = getPoachLoyaltyThreshold(ordinary.name, 'wei');
    checkLoyaltyThresholds();
    const priorRecord = getPoachableRecord(ordinary.name, fid);
    const start = run('pol7');
    const busy = run('pol3');
    const charged = G.factions[fid].res.gold;
    const duration = tech.current.turnsTotal;
    for (let i = 1; i < duration; i++) processTechResearch();
    const pending = [tech.current.turnsLeft, getTechEffect(fid, 'poachThreshold')];
    const experience = G.genStatExp?.[host.name]?.cha ?? 0;
    processTechResearch();
    const effect = getTechEffect(fid, 'poachThreshold');
    const thresholdAfter = getPoachLoyaltyThreshold(ordinary.name, 'wei');
    checkLoyaltyThresholds();
    const newRecord = getPoachableRecord(ordinary.name, fid)?.fid;
    const atThreshold = (() => {
      G.genLoyalty[ordinary.name] = thresholdAfter;
      checkLoyaltyThresholds();
      return getPoachableRecord(ordinary.name, fid);
    })();
    return {
      badId, noPrereq, foreign, tooPoor, warm, thresholdBefore, priorRecord, start, busy, charged,
      duration, pending, complete: [tech.researched.has('pol7'), tech.current],
      effect, thresholdAfter, newRecord, atThreshold, experience: (G.genStatExp?.[host.name]?.cha ?? 0) - experience,
    };
  });
  assert.deepEqual([state.badId, state.noPrereq, state.foreign, state.tooPoor, state.busy], Array(5).fill([0, 1]));
  assert.equal(state.warm, 0);
  assert.equal(state.thresholdBefore, 45);
  assert.equal(state.priorRecord, null);
  assert.deepEqual(state.start, [1, 0]);
  assert.equal(state.charged, 0);
  assert.equal(state.duration, 15);
  assert.deepEqual(state.pending, [1, 0]);
  assert.deepEqual(state.complete, [true, null]);
  assert.equal(state.effect, -5);
  assert.equal(state.thresholdAfter, 50);
  assert.equal(state.newRecord, 'wei');
  assert.equal(state.atThreshold, null);
  assert.ok(Math.abs(state.experience - 14.4) < 1e-9);
  return state;
}

async function checkFactionMorale(page) {
  const state = await page.evaluate(() => {
    const fid = 'shu';
    const candidate = G.generals[fid].find(g => g.role !== 'ruler' && getGenFaction(g.name, fid));
    const tag = getGenFaction(candidate.name, fid);
    const peers = G.generals[fid].filter(g => g.role !== 'ruler' && getGenFaction(g.name, fid) === tag);
    const tech = G.factions[fid]._tech;
    G.turn = 40;
    tech.researched = new Set();
    const rate = (mod, techIds) => {
      tech.researched = new Set(techIds);
      G.turn++;
      for (const g of peers) G.genFactionMod[g.name] = mod;
      return getFactionMoraleMod(candidate.name, fid);
    };
    const neutral = rate(15, []);
    const extremes = [rate(20, []), rate(-20, [])];
    const one = [rate(20, ['pol5']), rate(-20, ['pol5'])];
    const two = [rate(20, ['pol5', 'pol6']), rate(-20, ['pol5', 'pol6'])];
    const clamped = rate(19, ['pol5', 'pol6']);
    return { tag, neutral, extremes, one, two, clamped };
  });
  assert.equal(state.neutral, 0);
  assert.deepEqual(state.extremes, [30, -30]);
  assert.deepEqual(state.one, [18, -18]);
  assert.deepEqual(state.two, [6, -6]);
  assert.equal(state.clamped, 0);
  return state;
}

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r12-offices-research', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    for (const check of [checkOfficeLimits, checkResearch, checkFactionMorale]) {
      await start214ShuDirect(page);
      console.log(JSON.stringify(await check(page)));
      await page.reload();
    }
    consoleCollector.assertClean();
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
