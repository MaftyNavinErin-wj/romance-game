'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r22-wild-recruit-retry', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const state = await page.evaluate(() => {
      const fid = 'shu';
      const faction = G.factions[fid];
      G.turn = 70;
      const recruited = getAllRecruitedNames();
      const available = getAllWildGenDefs().filter(g => !recruited.has(g.name) && (g.minTurn || 1) <= G.turn);
      const target = available.find(g => GEN_TAGS[g.name]?.origin === 'humble');
      const outside = available.find(g => g.name !== target.name);
      const name = target.name;
      G.wildPool = [name];
      G.wildRecruitCD = {};
      faction.res.gold = 1499;
      const account = () => ({ gold: faction.res.gold, pool: G.wildPool.slice(),
        cd: G.wildRecruitCD[name] ?? null, inRoster: hasFacGen(fid, name) });
      const issue = general => executeClaudeActions(fid, [{ type: 'recruit_wild', general }]).executed;
      const initial = account();
      recruitWild('absent');
      recruitWild(outside.name);
      recruitWild(name);
      const denied = account();
      const directNoFunds = _doRecruitWild(name, fid, true);
      const directNotListed = _doRecruitWild(outside.name, fid, true);
      faction.res.gold = 4000;
      const random = Math.random;
      let first, cooling, directCooling, afterRejects, second, third, adopted;
      try {
        Math.random = () => 0.99;
        recruitWild(name);
        first = account();
        cooling = issue(name);
        directCooling = _doRecruitWild(name, fid, true);
        recruitWild(name);
        afterRejects = account();
        G.turn += 3;
        second = issue(name);
        third = account();
        G.turn += 3;
        faction.res.gold = 2500;
        Math.random = () => 0;
        recruitWild(name);
        adopted = account();
      } finally {
        Math.random = random;
      }
      return { name, initial, denied, directNoFunds, directNotListed, first, cooling, directCooling,
        afterRejects, second, third, adopted, join: G.genJoinTurn[name], source: G.genJoinSource[name],
        origin: G.genOrigFac[name], chronicle: G.genChronicle[name].map(row => row.text).join(' ') };
    });
    assert.equal(state.initial.gold, 1499);
    assert.deepEqual(state.denied, state.initial);
    assert.deepEqual([state.directNoFunds, state.directNotListed, state.cooling, state.directCooling], [false, false, 0, false]);
    assert.deepEqual(state.first, { gold: 2500, pool: [state.name], cd: { until: 73, failCount: 1 }, inRoster: false });
    assert.deepEqual(state.afterRejects, state.first);
    assert.equal(state.second, 1);
    assert.deepEqual(state.third, { gold: 500, pool: [state.name], cd: { until: 76, failCount: 2 }, inRoster: false });
    assert.deepEqual(state.adopted, { gold: 0, pool: [], cd: null, inRoster: true });
    assert.deepEqual([state.join, state.source, state.origin], [76, 'recruit', 'shu']);
    assert.match(state.chronicle, /寒门出身/);
    const training = await page.evaluate(name => {
      const gen = GEN_MAP[name];
      const base = gen.com;
      G.genStatExp = undefined;
      G.genStatBase = undefined;
      G.genAptExp = undefined;
      G.factions.shu._tech.researched = new Set();
      delete G.genPost['董允'];
      G.turn++;
      const invalidStat = addStatExp(name, 'com', 0);
      const beforeThreshold = addStatExp(name, 'com', 49);
      const atThreshold = addStatExp(name, 'com', 1);
      const atCap = addStatExp(name, 'com', 250);
      const beyondCap = addStatExp(name, 'com', 50);
      gen.apt = { ...gen.apt, heavy: 'C' };
      const invalidAptitude = addAptExp(name, 'heavy', 0);
      const attempts = [39, 1, 60, 100, 100].map(amount => {
        const leveled = addAptExp(name, 'heavy', amount);
        return [leveled, gen.apt.heavy];
      });
      return { base, final: gen.com, invalidStat, beforeThreshold, atThreshold, atCap, beyondCap,
        invalidAptitude, attempts, statExperience: G.genStatExp[name].com, aptitudeExperience: G.genAptExp[name].heavy };
    }, state.name);
    assert.deepEqual([training.invalidStat, training.beforeThreshold, training.atThreshold, training.atCap, training.beyondCap],
      [false, false, true, true, false]);
    assert.equal(training.final, training.base + 5);
    assert.equal(training.statExperience, 50);
    assert.equal(training.invalidAptitude, false);
    assert.deepEqual(training.attempts, [[false, 'C'], [true, 'B'], [true, 'A'], [true, 'S'], [false, 'S']]);
    assert.equal(training.aptitudeExperience, 0);
    console.log('PASS wild recruitment fees, probation and post-recruit training thresholds');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
