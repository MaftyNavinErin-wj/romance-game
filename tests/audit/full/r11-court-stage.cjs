'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function checkPromotion(page) {
  const state = await page.evaluate(() => {
    const fid = 'shu';
    const states = Object.keys(STATE_CITIES).filter(id => STATE_TIER[id] !== 'small');
    const [first, second] = states.filter(id => STATE_CITIES[id].length >= 4);
    const [small] = Object.keys(STATE_CITIES).filter(id => STATE_TIER[id] === 'small');
    const cityIds = new Set([...STATE_CITIES[first].slice(0, 3), ...STATE_CITIES[second].slice(0, 3)]);
    for (const [id, city] of Object.entries(G.cities)) city.fac = cityIds.has(id) ? fid : 'wei';
    for (const id of STATE_CITIES[small]) G.cities[id].fac = fid;
    G.turn = 10;
    setFactionIdentity(fid, 'stage', 'warlord');
    setFactionIdentity(fid, 'anchorState', null);
    delete G.factions[fid]._stateAnchorClock;
    const run = turn => {
      G.turn = turn;
      processStageEvolution();
      return [getStage(fid), getAnchorState(fid)];
    };
    const start = run(10);
    const valid = getQualifiedStates(fid);
    const interruptedCity = G.cities[STATE_CITIES[first][0]];
    interruptedCity.fac = 'wei';
    run(11);
    const broken = { ...G.factions[fid]._stateAnchorClock };
    interruptedCity.fac = fid;
    run(12);
    const restart = { ...G.factions[fid]._stateAnchorClock };
    const tooEarly = run(27);
    const regional = run(28);
    const extra = Object.keys(G.cities).filter(id => !cityIds.has(id));
    const nine = new Set([...cityIds, ...extra.slice(0, 3)]);
    for (const [id, city] of Object.entries(G.cities)) city.fac = nine.has(id) ? fid : 'wei';
    const short = run(29);
    G.cities[extra[3]].fac = fid;
    const regime = run(30);
    return { first, second, valid, start, broken, restart, tooEarly, regional, short, regime };
  });
  assert.deepEqual(state.valid, [state.first, state.second]);
  assert.deepEqual(state.start, ['warlord', null]);
  assert.deepEqual(state.broken, { [state.second]: 10 });
  assert.deepEqual(state.restart, { [state.first]: 12, [state.second]: 10 });
  assert.deepEqual(state.tooEarly, ['warlord', null]);
  assert.deepEqual(state.regional, ['regional', state.second]);
  assert.deepEqual(state.short, ['regional', state.second]);
  assert.deepEqual(state.regime, ['regime', null]);
  return state;
}

async function checkEnthronement(page) {
  const state = await page.evaluate(() => {
    const fid = 'wei';
    const originalType = getFactionIdentity(fid).type;
    setFactionIdentity('wu', 'type', 'emperor');
    G.reputation[fid] = 30;
    const hua = '\u534e\u6b46';
    G.genPost = {};
    const ids = Object.keys(G.cities);
    const give = n => ids.forEach((id, i) => { G.cities[id].fac = i < n ? fid : 'shu'; });
    const can = () => canEnthrone(fid);
    const run = () => {
      const { executed, skipped } = executeClaudeActions(fid, [{ type: 'enthrone' }]);
      return [executed, skipped];
    };
    G.turn = 23;
    give(10);
    G.reputation[fid] = 40;
    const early = can();
    G.turn++;
    give(9);
    const short = can();
    give(10);
    G.reputation[fid] = 39;
    const low = can();
    G.reputation[fid] = 40;
    const standard = can();
    give(8);
    G.reputation[fid] = 30;
    G.genPost[hua] = ALL_POSTS[0].name;
    const skilled = can();
    give(7);
    const skilledShort = can();
    give(8);
    const treaty = G.diplo['wei-shu'];
    const before = { ...treaty };
    treaty.status = 'vassal';
    treaty.suzerain = 'shu';
    const vassal = can();
    G.diplo['wei-shu'] = before;
    for (const key of ['wei-shu', 'shu-wei', 'wei-wu', 'wu-wei']) G.diplo[key].rel = 30;
    G.factions.wei.ethos.mandate = 29;
    const lowMandate = run();
    G.factions.wei.ethos.mandate = 30;
    const success = run();
    return {
      originalType, early, short, low, standard, skilled, skilledShort, vassal, lowMandate, success,
      after: [getFactionIdentity(fid).type, G.emperor, G.reputation[fid], G.factions.wei.ethos.mandate, can()],
      relations: ['wei-shu', 'shu-wei', 'wei-wu', 'wu-wei'].map(key => G.diplo[key].rel),
    };
  });
  assert.deepEqual(
    [state.early, state.short, state.low, state.standard, state.skilled, state.skilledShort, state.vassal],
    [false, false, false, true, true, false, false],
  );
  assert.deepEqual(state.lowMandate, [0, 1]);
  assert.equal(state.originalType, 'emperor_holder');
  assert.deepEqual(state.success, [1, 0]);
  assert.deepEqual(state.after, ['emperor', null, 40, 58, false]);
  assert.deepEqual(state.relations, [15, 15, 5, 5]);
  return state;
}

async function checkCouncil(page) {
  const setup = await page.evaluate(() => {
    const names = G.generals.shu.filter(g => g.role !== 'ruler').slice(0, 4).map(g => g.name);
    const slots = [['mil', 1], ['mil', 2], ['civ', 2], ['civ', 2]];
    G.genPost = {};
    names.forEach((name, i) => {
      const [track, tier] = slots[i];
      G.genPost[name] = ALL_POSTS.find(p => p.track === track && p.tier === tier).name;
      Object.assign(GEN_MAP[name], { com: 90, pol: 80 });
    });
    G.courtDecrees = [];
    G.turn = 21;
    const random = Math.random;
    Math.random = () => 0;
    try {
      triggerCourtCouncil();
    } finally {
      Math.random = random;
    }
    const proposals = window._pendingCourtCouncil;
    const picker = _aiCourtSelect('shu', proposals);
    _checkPendingCourtAfterPopup(0);
    return { proposals: proposals.map(p => p.proposal.id), picker };
  });
  assert.deepEqual(setup.proposals, ['conscript', 'upkeep', 'farm', 'trade']);
  assert.deepEqual(setup.picker, [2, 0]);
  const cards = page.locator('#courtModal .court-card');
  const confirm = page.locator('#_courtBtnOk');
  await cards.nth(0).click();
  await confirm.click();
  assert.equal(await page.locator('#courtModal').isVisible(), true);
  await cards.nth(2).click();
  await cards.nth(3).click();
  await confirm.click();
  assert.equal(await page.locator('#courtModal').isVisible(), false);
  const state = await page.evaluate(() => {
    const chosen = G.courtDecrees.filter(d => d.fid === 'shu')
      .map(d => [d.buffKey, Math.round(d.effectVal * 1000), d.expiresAt]);
    const read = (turn, settlement) => {
      G.turn = turn;
      const { foodProd, recruitCost } = getCourtDecreeBuffs('shu', settlement);
      return [Math.round(foodProd * 1000), Math.round(recruitCost * 1000)];
    };
    const lastActive = read(23, false);
    const normalExpiry = read(24, false);
    const settleExpiry = read(24, true);
    _expireCourtDecrees();
    return { chosen, lastActive, normalExpiry, settleExpiry, remaining: G.courtDecrees.length };
  });
  assert.deepEqual(state, {
    chosen: [['recruitCost', -170, 24], ['foodProd', 130, 24]],
    lastActive: [130, -170], normalExpiry: [0, 0], settleExpiry: [130, 0], remaining: 0,
  });
  return { ...setup, ...state };
}

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r11-court-stage', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    for (const check of [checkPromotion, checkEnthronement, checkCouncil]) {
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
