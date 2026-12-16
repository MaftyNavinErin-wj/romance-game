'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r32-people-recruitment', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const state = await page.evaluate(() => {
      const fid = 'wei';
      const name = '孟达';
      const faction = G.factions[fid];
      const definition = getWildGenDef(name);
      const recruit = () => {
        const { executed, skipped } = executeClaudeActions(fid, [{ type: 'recruit_wild', general: name }]);
        return [executed, skipped];
      };
      const observe = () => ({
        gold: faction.res.gold,
        roster: G.generals[fid].filter(g => g.name === name).length,
        inPool: G.wildPool.includes(name),
        cooldown: G.wildRecruitCD[name] ?? null,
      });
      G.turn = 30;
      faction.res.gold = 1500;
      const originalRandom = Math.random;
      let rolls = 0;
      let roll = 0.99;
      Math.random = () => { rolls++; return roll; };
      try {
        const initial = observe();
        const failed = recruit();
        const afterFailure = observe();
        faction.res.gold = 1999;
        G.turn = 32;
        const blockedEarly = recruit();
        const afterEarly = observe();
        G.turn = 33;
        const blockedPoor = recruit();
        const afterPoor = observe();
        faction.res.gold = 2000;
        roll = 0;
        const succeeded = recruit();
        const afterSuccess = observe();
        const recruitRolls = rolls;
        const member = G.generals[fid].find(g => g.name === name);
        const recruited = {
          loyalty: [G.genLoyalty[name], G.loyaltyAccum[name]],
          joins: [G.genJoinTurn[name], G.genJoinSource[name], G.genOrigFac[name], G.genOrigRole[name]],
          chronicle: G.genChronicle[name].map(entry => entry.text),
          cloned: member !== definition && member.apt !== definition.apt && GEN_MAP[name] === member,
        };

        const setLoyalty = value => { G.genLoyalty[name] = G.loyaltyAccum[name] = value; };
        const track = () => {
          checkLoyaltyThresholds();
          return { ...observe(), eligibility: G.recruitableGens[name] ?? null };
        };
        G.turn = 41;
        setLoyalty(24);
        const eighthTurn = track();
        G.turn = 42;
        setLoyalty(55);
        const speculatorBoundary = track();
        setLoyalty(25);
        const eligible = track();
        G.turn++;
        setLoyalty(55);
        const recovered = track();
        setLoyalty(24);
        const departed = track();
        const departure = {
          origin: getWildGenDef(name).defectedFrom,
          turn: getWildGenDef(name).defectedTurn,
          chronicle: G.genChronicle[name].at(-1).text,
        };
        return { initial, failed, afterFailure, blockedEarly, afterEarly, blockedPoor, afterPoor,
          succeeded, afterSuccess, recruitRolls, recruited, eighthTurn, speculatorBoundary,
          eligible, recovered, departed, departure };
      } finally {
        Math.random = originalRandom;
      }
    });

    assert.deepEqual(state.initial, { gold: 1500, roster: 0, inPool: true, cooldown: null });
    assert.deepEqual(state.failed, [1, 0], 'an attempted recruit consumed its command even on failure');
    assert.deepEqual(state.afterFailure, { ...state.initial, gold: 0, cooldown: { until: 33, failCount: 1 } });
    assert.deepEqual(state.blockedEarly, [0, 1]);
    assert.deepEqual(state.afterEarly, { ...state.afterFailure, gold: 1999 });
    assert.deepEqual(state.blockedPoor, [0, 1]);
    assert.deepEqual(state.afterPoor, state.afterEarly);
    assert.deepEqual(state.succeeded, [1, 0]);
    assert.deepEqual(state.afterSuccess, { gold: 0, roster: 1, inPool: false, cooldown: null });
    assert.equal(state.recruitRolls, 2);
    assert.deepEqual(state.recruited.loyalty, [40, 40]);
    assert.deepEqual(state.recruited.joins, [33, 'recruit', 'wei', 'general']);
    assert.equal(state.recruited.cloned, true);
    assert.equal(state.recruited.chronicle.length, 1);
    assert.match(state.recruited.chronicle[0], /地方豪族.*扶风/);

    const protectedRecruit = { ...state.afterSuccess, eligibility: null };
    assert.deepEqual(state.eighthTurn, protectedRecruit);
    assert.deepEqual(state.speculatorBoundary, protectedRecruit);
    assert.deepEqual(state.eligible, { ...protectedRecruit, eligibility: { fid: 'wei', since: 42 } });
    assert.deepEqual(state.recovered, protectedRecruit);
    assert.deepEqual(state.departed, { ...protectedRecruit, roster: 0, inPool: true });
    assert.equal(state.departure.origin, 'wei');
    assert.equal(state.departure.turn, 43);
    assert.match(state.departure.chronicle, /孟达.*离开/);
    consoleCollector.assertClean();
    console.log('PASS recruitment cost and retry gates, nine-turn protection, loyalty thresholds, and departure');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
