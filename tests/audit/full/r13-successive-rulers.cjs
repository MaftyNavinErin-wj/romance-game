'use strict';

const assert = require('node:assert/strict');
const { launchGame, reopenSlot, saveSlot } = require('../../visual_common');

async function step(page) {
  const from = await page.evaluate(() => G.turn);
  await page.locator('#btnTurn').click();
  await page.waitForFunction(turn => G.turn === turn + 1 && !document.getElementById('btnTurn').disabled, from);
}

async function successionState(page, fixture) {
  return page.evaluate(({ first, second, witness, dead }) => {
    const fid = 'wei';
    const roles = G.generals[fid].filter(g => g.role === 'ruler').map(g => g.name);
    const ruler = getFactionRuler(fid);
    return {
      ruler, roles, indexed: GEN_MAP[ruler] === G.generals[fid].find(g => g.name === ruler),
      scenarioRuler: getFactionDef(fid).ruler, historicalIdentity: getFactionIdentity(fid).type,
      claimantDates: [dead, first, second].map(name => Object.hasOwn(G.genNaturalDeathTurn, name)),
      dead: [dead, first, second].map(name => G.deadGenerals.has(name)),
      offices: [G.cities.luoyang.prefect, G.factions[fid].strategist, G.genPost[first] ?? null, G.genPost[second] ?? null],
      loyal: [first, second, witness].map(name => [G.genLoyalty[name], G.loyaltyAccum[name]]),
      currentRulerPoachable: !!getPoachableRecord(ruler, 'shu'),
    };
  }, fixture);
}

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r13-successive-rulers', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await page.locator('#titleScreen .primary').click();
    await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
    await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
    const fixture = await page.evaluate(() => {
      runAI = async () => {};
      G._eventCooldown = Object.fromEntries(EVENT_DEFS.map(event => [event.id, 99]));
      const fid = 'wei';
      const dead = getFactionRuler(fid);
      const candidates = G.generals[fid].filter(g => g.role !== 'ruler');
      const clan = candidates.filter(g => _isClanRoyalty(g.name, fid, dead));
      const first = clan[0];
      const second = clan[1];
      const witness = candidates.find(g => !_isClanRoyalty(g.name, fid, dead));
      for (const g of clan) g.cha = 40;
      first.cha = 81;
      second.cha = 80;
      witness.cha = 100;
      G.genLoyalty[second.name] = G.loyaltyAccum[second.name] = 85;
      G.genLoyalty[witness.name] = G.loyaltyAccum[witness.name] = 80;
      G.recruitableGens[first.name] = { fid, since: G.turn - 1 };
      G.cities.luoyang.prefect = first.name;
      G.factions[fid].strategist = first.name;
      const major = ALL_POSTS.find(p => p.tier === 1 && p.track === 'mil');
      G.genPost = {};
      G.genPost[first.name] = major.name;
      G.genNaturalDeathTurn[dead] = G.turn + 1;
      for (const name of Object.keys(G.genNaturalDeathTurn)) if (name !== dead) G.genNaturalDeathTurn[name] = G.turn + 50;
      return { dead, first: first.name, second: second.name, witness: witness.name, office: major.name };
    });
    await step(page);
    const first = await successionState(page, fixture);
    assert.equal(first.ruler, fixture.first);
    assert.deepEqual(first.roles, [fixture.first]);
    assert.equal(await page.locator('.fc.wei .fc-r').innerText(), fixture.first);
    assert.equal(first.scenarioRuler, fixture.dead);
    assert.equal(first.indexed, true);
    assert.deepEqual(first.dead, [true, false, false]);
    assert.deepEqual(first.claimantDates, [false, true, true]);
    assert.deepEqual(first.offices, [null, null, null, null]);
    assert.deepEqual(first.loyal[0], [100, 100]);
    assert.equal(first.currentRulerPoachable, false);
    await saveSlot(page, 1);
    const reopened = await reopenSlot(page, 1);
    assert.deepEqual(await successionState(reopened, fixture), first);
    const between = await reopened.evaluate(({ first, second, office }) => {
      runAI = async () => {};
      const fid = 'wei';
      const run = (type, general, post) => {
        const { executed, skipped } = executeClaudeActions(fid, [{ type, general, post }]);
        return [executed, skipped];
      };
      G.genMerit[first] = G.genMerit[second] = 100;
      const rejectPost = run('appoint_post', first, office);
      const rejectStrategist = run('set_strategist', first);
      const appoint = run('appoint_post', second, office);
      G.genNaturalDeathTurn[first] = G.turn + 1;
      return { rejectPost, rejectStrategist, appoint, office: G.genPost[second] };
    }, fixture);
    assert.deepEqual(between, { rejectPost: [0, 1], rejectStrategist: [0, 1], appoint: [1, 0], office: fixture.office });
    await step(reopened);
    const second = await successionState(reopened, fixture);
    assert.equal(second.ruler, fixture.second);
    assert.deepEqual(second.roles, [fixture.second]);
    assert.equal(await reopened.locator('.fc.wei .fc-r').innerText(), fixture.second);
    assert.equal(second.scenarioRuler, fixture.dead);
    assert.equal(second.indexed, true);
    assert.equal(second.historicalIdentity, first.historicalIdentity);
    assert.deepEqual(second.dead, [true, true, false]);
    assert.deepEqual(second.claimantDates, [false, false, true]);
    assert.deepEqual(second.offices, [null, null, null, null]);
    assert.deepEqual(second.loyal[1], [100, 100]);
    assert.ok(second.loyal[2][0] < first.loyal[2][0]);
    assert.equal(second.currentRulerPoachable, false);
    console.log(JSON.stringify({ fixture, first, between, second }));
    consoleCollector.assertClean();
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
