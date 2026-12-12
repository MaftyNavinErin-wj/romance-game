'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

const tab = (page, name) => page.locator(`.tab[onclick="switchTab('${name}')"]`);
const stagePanel = page => page.locator('#rightContent .court-stage');

async function checkAnchor(page) {
  const fixture = await page.evaluate(() => {
    const fid = 'shu';
    const states = Object.keys(STATE_CITIES).filter(id => STATE_TIER[id] === 'large' && STATE_CITIES[id].length >= 3);
    const [first, second] = states;
    const firstCities = STATE_CITIES[first].slice(0, 3);
    const secondCities = STATE_CITIES[second].slice(0, 3);
    const held = new Set([...firstCities, ...secondCities]);
    for (const [id, city] of Object.entries(G.cities)) {
      city.fac = held.has(id) ? fid : 'wei';
      city.pop = 10000;
    }
    for (const id of secondCities) G.cities[id].pop = 100000;
    G.turn = 20;
    G.selFac = fid;
    setFactionIdentity(fid, 'stage', 'warlord');
    setFactionIdentity(fid, 'anchorState', null);
    G.factions[fid]._stateAnchorClock = {};
    processStageEvolution();
    G.turn += 17;
    const clock = { ...G.factions[fid]._stateAnchorClock };
    return {
      first, second, firstCities, secondCities, clock,
      firstName: STATE_NAMES[first], secondName: STATE_NAMES[second],
      qualified: getQualifiedStates(fid), preliminary: checkStagePromotion(fid),
    };
  });
  assert.deepEqual(fixture.qualified, [fixture.first, fixture.second]);
  assert.deepEqual(fixture.clock, { [fixture.first]: 20, [fixture.second]: 20 });
  assert.equal(fixture.preliminary, null);
  await tab(page, 'faction').click();
  const progress = await stagePanel(page).innerText();
  assert.ok(progress.includes(fixture.firstName));
  assert.match(progress, /17[^\d]+1[^\d]/);
  const result = await page.evaluate(({ first, second, firstCities, secondCities }) => {
    G.turn++;
    const higherSecond = checkStagePromotion('shu').anchorState;
    for (const id of firstCities) G.cities[id].pop = 200000;
    const higherFirst = checkStagePromotion('shu').anchorState;
    for (const id of secondCities) G.cities[id].pop = 300000;
    processStageEvolution();
    return {
      higherSecond, higherFirst, stage: getStage('shu'), anchor: getAnchorState('shu'),
      counts: [countCitiesInState('shu', first), countCitiesInState('shu', second)],
    };
  }, fixture);
  assert.deepEqual(result, { higherSecond: fixture.second, higherFirst: fixture.first, stage: 'regional', anchor: fixture.second, counts: [3, 3] });
  await tab(page, 'faction').click();
  const promoted = await stagePanel(page).innerText();
  assert.ok(promoted.includes(fixture.secondName));
  assert.match(promoted, /6\/10/);
  return { fixture, progress, result, promoted };
}

async function checkDecree(page) {
  const fixture = await page.evaluate(() => {
    const fid = 'shu';
    const proposer = G.generals[fid].find(g => g.role !== 'ruler');
    proposer.pol = 80;
    G.genPost = { [proposer.name]: ALL_POSTS.find(p => p.tier === 1 && p.track === 'civ').name };
    G.courtDecrees = [];
    G.turn = 20;
    G.selFac = fid;
    runAI = async () => {};
    G._eventCooldown = Object.fromEntries(EVENT_DEFS.map(event => [event.id, 99]));
    const random = Math.random;
    Math.random = () => 0;
    try {
      triggerCourtCouncil();
    } finally {
      Math.random = random;
    }
    const [proposal] = window._pendingCourtCouncil;
    _checkPendingCourtAfterPopup(0);
    return { decree: proposal.proposal.name, proposer: proposer.name, turn: G.turn };
  });
  await page.waitForFunction(() => G.courtDecrees.length === 1);
  const decree = page.locator('#rightContent').getByText(fixture.decree, { exact: false });
  const narrative = page.locator('.court-narrative');
  const rows = [];
  for (const turn of [20, 21, 22, 23, 24]) {
    if (turn > fixture.turn) {
      const row = await page.evaluate(async () => {
        const original = processCityFood;
        let observed;
        processCityFood = city => {
          if (city.id !== 'chengdu') return original(city);
          const faction = G.factions.shu;
          const scaled = faction._postBuffs.foodProd;
          const base = calcPostBuffs('shu').foodProd;
          faction._postBuffs.foodProd = base;
          const without = getCityFoodSettlement(city).storage;
          faction._postBuffs.foodProd = scaled;
          const result = original(city);
          observed = { turn: G.turn, bonus: Math.round((scaled - base) * 100), without, with: city.storage };
          return result;
        };
        try {
          await nextTurn();
          return observed;
        } finally {
          processCityFood = original;
        }
      });
      assert.equal(row.turn, turn);
      rows.push(row);
    }
    await tab(page, 'faction').click();
    if (turn < 23) {
      assert.equal(await decree.isVisible(), true);
      const text = await decree.locator('..').innerText();
      assert.ok(text.includes(fixture.proposer));
      assert.match(text, new RegExp(`${23 - turn}\\s*\\u65ec`));
      assert.match(await narrative.innerText(), /朝议令行1道/);
    } else {
      assert.equal(await decree.count(), 0);
      assert.doesNotMatch(await narrative.innerText(), /朝议令行1道/);
    }
  }
  assert.deepEqual(rows.map(row => row.bonus), [13, 13, 13, 0]);
  assert.deepEqual(rows.map(row => Number((row.with - row.without).toFixed(2))), [66.5, 66.5, 66.5, 0]);
  return { fixture, rows };
}

async function checkResearchPicker(page) {
  const fixture = await page.evaluate(() => {
    const [prefect, stationed, host] = G.generals.shu.filter(g => g.role !== 'ruler');
    const city = G.cities.chengdu;
    city.prefect = prefect.name;
    host.pol = 80;
    const unit = createUnit({
      fac: 'shu', spawnCityId: 'chengdu',
      squads: [{ genName: stationed.name, troops: 200, maxTroops: 200, morale: 80, type: 'heavy' }],
    });
    G.units = [unit];
    G.factions.shu._tech.researched = new Set();
    G.factions.shu._tech.current = null;
    G.factions.shu.res.gold = 400;
    return { prefect: prefect.name, stationed: stationed.name, host: host.name, ruler: getFactionRuler('shu') };
  });
  await tab(page, 'tech').click();
  await page.locator('[onclick="openTechResearchPicker(\'civ1\')"]').click();
  const candidate = name => page.locator(`#genericModalBody [onclick="confirmTechResearch('civ1','${name}')"]`);
  for (const name of [fixture.prefect, fixture.stationed, fixture.ruler]) {
    assert.equal(await candidate(name).count(), 0);
  }
  await candidate(fixture.host).click();
  const state = await page.evaluate(() => ({ project: G.factions.shu._tech.current, gold: G.factions.shu.res.gold }));
  assert.deepEqual(state, { project: { techId: 'civ1', genName: fixture.host, turnsLeft: 5, turnsTotal: 5 }, gold: 0 });
  return { fixture, ...state };
}

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r19-court-panels', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    for (const check of [checkAnchor, checkDecree, checkResearchPicker]) {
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
