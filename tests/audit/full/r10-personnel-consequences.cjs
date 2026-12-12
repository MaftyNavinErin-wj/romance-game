'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function checkOffices(page) {
  const state = await page.evaluate(() => {
    const fid = 'shu';
    const candidate = G.generals[fid].find(g => g.role !== 'ruler').name;
    const post = ALL_POSTS.find(p => p.track === 'civ' && p.tier === 1);
    setFactionIdentity(fid, 'stage', 'regime');
    G.genPost = {};
    const run = (type, general, postName) => {
      const { executed, skipped } = executeClaudeActions(fid, [{ type, general, post: postName }]);
      return [executed, skipped];
    };
    G.genLoyalty[candidate] = G.loyaltyAccum[candidate] = 96;
    G.genMerit[candidate] = post.merit - 1;
    const insufficient = run('appoint_post', candidate, post.name);
    G.genMerit[candidate]++;
    const appointed = run('appoint_post', candidate, post.name);
    const capped = [G.genLoyalty[candidate], G.loyaltyAccum[candidate]];
    const sameTurn = run('dismiss_post', candidate);
    G.turn++;
    const dismissed = run('dismiss_post', candidate);
    const dismissedLoyalty = [G.genLoyalty[candidate], G.loyaltyAccum[candidate]];
    const empty = run('dismiss_post', candidate);
    return { insufficient, appointed, capped, sameTurn, dismissed, dismissedLoyalty, empty, office: G.genPost[candidate] ?? null };
  });
  assert.deepEqual(state, {
    insufficient: [0, 1], appointed: [1, 0], capped: [100, 100], sameTurn: [0, 1],
    dismissed: [1, 0], dismissedLoyalty: [97, 97], empty: [0, 1], office: null,
  });
  return state;
}

async function checkExecution(page) {
  const people = await page.evaluate(() => {
    const killer = getFactionRuler('shu');
    const [victim, sworn, friend, neutral] = G.generals.wei.filter(g => g.role !== 'ruler').map(g => g.name);
    G.intimacy = {};
    G.intimacyNotified = {};
    for (const [peer, value] of [[sworn, 75], [friend, 50], [neutral, 49]]) {
      setIntimacy(victim, peer, value);
      setIntimacy(killer, peer, -60);
    }
    const makeUnit = members => createUnit({
      fac: 'wei', spawnCityId: 'luoyang',
      squads: members.map(genName => ({ genName, troops: 250, maxTroops: 250, morale: 80, type: 'heavy' })),
    });
    const solo = makeUnit([victim]);
    const joint = makeUnit([victim, friend]);
    G.units.push(solo, joint);
    G.selUnitId = solo.id;
    G.cities.luoyang.prefect = victim;
    G.factions.wei.strategist = victim;
    G.genPost[victim] = ALL_POSTS[0].name;
    G.genNaturalDeathTurn[victim] = G.turn + 30;
    G.genFactionMod[victim] = 4;
    G.genFactionModLog[victim] = [{ turn: G.turn, delta: 4, after: 4 }];
    G.recruitableGens[victim] = { fid: 'wei', since: G.turn };
    setRetainers(victim, 300, 'heavy');
    resolvePrisoners([victim], 'shu', true);
    showNextPrisonerModal();
    return { killer, victim, sworn, friend, neutral, solo: solo.id, joint: joint.id };
  });
  await page.locator('#prisonerModal button[onclick*="execute"]').click();
  const state = await page.evaluate(({ killer, victim, sworn, friend, neutral, solo, joint }) => ({
    relationships: [sworn, friend, neutral].map(peer => getIntimacy(peer, killer)),
    dead: G.deadGenerals.has(victim),
    holds: hasFacGen('wei', victim),
    appointments: [G.cities.luoyang.prefect, G.factions.wei.strategist, G.genPost[victim] ?? null],
    staleFields: ['genNaturalDeathTurn', 'genFactionMod', 'genFactionModLog', 'recruitableGens']
      .filter(field => Object.hasOwn(G[field], victim)),
    retainers: getRetainers(victim),
    soloExists: G.units.some(unit => unit.id === solo),
    joint: G.units.find(unit => unit.id === joint).squads.map(squad => [squad.genName, squad.troops]),
    selected: G.selUnitId,
  }), people);
  assert.deepEqual(state, {
    relationships: [-100, -90, -60], dead: true, holds: false,
    appointments: [null, null, null], staleFields: [], retainers: 0,
    soloExists: false, joint: [[people.friend, 250]], selected: null,
  });
  return { people, ...state };
}

async function checkThresholds(page) {
  const state = await page.evaluate(() => {
    const player = getFactionRuler('shu');
    const [candidate, missing] = G.generals.shu.filter(g => g.role !== 'ruler').map(g => g.name);
    const [first, second] = G.generals.wei.filter(g => g.role !== 'ruler').map(g => g.name);
    G.turn = 50;
    G.intimacy = {};
    delete G.intimacyNotified;
    const snapshot = () => Object.keys(G.intimacyNotified).sort();
    const otherKey = _intimacyKey(first, second);
    const bond = _intimacyKey(player, first);
    const rival = _intimacyKey(player, second);
    setIntimacy(first, second, 100);
    setIntimacy(player, first, 74);
    setIntimacy(player, second, -74);
    checkIntimacyThresholds();
    const before = snapshot();
    addIntimacy(first, player, 1);
    addIntimacy(second, player, -1);
    const chronicleBefore = G.genChronicle[player]?.length ?? 0;
    const alerts = [0, 1, 2].map(() => {
      checkIntimacyThresholds();
      return snapshot();
    });
    const chronicleAdded = G.genChronicle[player].length - chronicleBefore;
    const record = { fid: 'shu', since: 42 };
    G.genJoinTurn[candidate] = 42;
    G.genLoyalty[candidate] = 25;
    G.recruitableGens[candidate] = record;
    G.recruitableGens[missing] = { fid: 'none', since: 0 };
    checkLoyaltyThresholds();
    const stale = [candidate, missing].filter(name => !!G.recruitableGens[name]);
    G.turn++;
    checkLoyaltyThresholds();
    const ageNine = getPoachableRecord(candidate, 'wei')?.since;
    const own = getPoachableRecord(candidate, 'shu');
    G._poachVulnerable = { [candidate]: { threshold: 62 } };
    G.genLoyalty[candidate] = 61;
    checkLoyaltyThresholds();
    const below = getPoachableRecord(candidate, 'wei')?.since;
    G.genLoyalty[candidate] = 62;
    checkLoyaltyThresholds();
    const equal = getPoachableRecord(candidate, 'wei');
    G.genLoyalty[candidate] = 24;
    checkLoyaltyThresholds();
    return {
      before, alerts, bond: bond + '_pos', rival: rival + '_neg', foreign: otherKey + '_pos',
      chronicleAdded, stale, ageNine, own, below, equal, defected: getWildGenDef(candidate)?.defectedFrom,
    };
  });
  const both = [state.bond, state.rival].sort();
  assert.deepEqual(state.before, []);
  assert.deepEqual(state.alerts, [[state.bond], both, both]);
  assert.equal(state.chronicleAdded, 2);
  assert.deepEqual(state.stale, []);
  assert.equal(state.ageNine, 51);
  assert.equal(state.own, null);
  assert.equal(state.below, 51);
  assert.equal(state.equal, null);
  assert.equal(state.defected, 'shu');
  return state;
}

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r10-personnel-consequences', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    console.log(JSON.stringify(await checkOffices(page)));
    await page.reload();
    await start214ShuDirect(page);
    console.log(JSON.stringify(await checkExecution(page)));
    await page.reload();
    await start214ShuDirect(page);
    console.log(JSON.stringify(await checkThresholds(page)));
    consoleCollector.assertClean();
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
