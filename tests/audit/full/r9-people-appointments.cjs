'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function checkAppointments(page) {
  const result = await page.evaluate(() => {
    const city = G.cities.chengdu;
    const name = G.generals.shu.find(g => g.role !== 'ruler' && g.name !== city.prefect &&
      !_genDeployed(g.name, 'shu')).name;
    const former = G.generals.shu.find(g => g.role !== 'ruler' && g.name !== name).name;
    city.prefect = former;
    const foreign = G.generals.wei.find(g => g.role !== 'ruler').name;
    for (const person of [name, former].filter(Boolean)) {
      G.genLoyalty[person] = 65;
      G.loyaltyAccum[person] = 65;
    }
    const run = (type, fields) => {
      const { executed, skipped, errors } = executeClaudeActions('shu', [{ type, ...fields }]);
      return { executed, skipped, unexpectedErrors: errors.filter(error => !error.startsWith('SKIP: ')) };
    };
    const prefect = (city, general) => run('set_prefect', { city, general });
    const strategist = general => run('set_strategist', { general });

    G.factions.shu._tech.current = { genName: name };
    const rejected = [
      prefect('a missing city', name), prefect('jianye', name), prefect('chengdu', foreign),
      prefect('chengdu', name), strategist(foreign), strategist(getFactionRuler('shu')),
    ];
    G.factions.shu._tech.current = null;
    const army = createUnit({
      fac: 'shu', spawnCityId: 'chengdu',
      squads: [{ genName: name, troops: 211, maxTroops: 211, morale: 80, type: 'heavy' }],
    });
    G.units.push(army);
    rejected.push(prefect('chengdu', name));
    G.units = G.units.filter(unit => unit.id !== army.id);
    const untouched = !hasChangedDutyThisTurn(name) && !hasChangedDutyThisTurn(foreign);
    const appointed = prefect('chengdu', name);
    const repeat = prefect('chengdu', name);
    const removeSameTurn = prefect('chengdu', null);
    const actual = { prefect: city.prefect, loyalty: G.genLoyalty[name], formerLoyalty: G.genLoyalty[former] };
    G.turn++;
    const removed = prefect('chengdu', null);
    const final = { prefect: city.prefect, loyalty: G.genLoyalty[name], accum: G.loyaltyAccum[name] };
    G.turn++;
    G.factions.shu.strategist = former;
    const strategistAppointed = strategist(name);
    const strategistRepeated = strategist(name);
    const beforeDismiss = [G.factions.shu.strategist, G.genLoyalty[name], G.genLoyalty[former]];
    G.turn++;
    const strategistRemoved = strategist(null);
    return {
      name, former, rejected, untouched, appointed, repeat, removeSameTurn, actual, removed,
      final, strategistAppointed, strategistRepeated, beforeDismiss, strategistRemoved,
      afterDismiss: [G.factions.shu.strategist, G.genLoyalty[name], G.loyaltyAccum[name]],
    };
  });
  const accepted = { executed: 1, skipped: 0, unexpectedErrors: [] };
  const ignored = { executed: 0, skipped: 1, unexpectedErrors: [] };
  assert.deepEqual(result.rejected, Array(7).fill(ignored));
  assert.equal(result.untouched, true);
  assert.deepEqual(result.appointed, accepted);
  assert.deepEqual(result.repeat, ignored);
  assert.deepEqual(result.removeSameTurn, ignored);
  assert.deepEqual(result.actual, { prefect: result.name, loyalty: 73, formerLoyalty: 62 });
  assert.deepEqual(result.removed, accepted);
  assert.deepEqual(result.final, { prefect: null, loyalty: 70, accum: 70 });
  assert.deepEqual(result.strategistAppointed, accepted);
  assert.deepEqual(result.strategistRepeated, ignored);
  assert.deepEqual(result.beforeDismiss, [result.name, 75, 60]);
  assert.deepEqual(result.strategistRemoved, accepted);
  assert.deepEqual(result.afterDismiss, [null, 73, 73]);
  return result;
}

async function checkPoach(page) {
  const result = await page.evaluate(() => {
    const name = '于禁';
    const ally = G.generals.wei.find(g => g.role !== 'ruler' && g.name !== name).name;
    const office = ALL_POSTS.find(post => post.tier === 1).name;
    G.turn = 20;
    G.factions.shu.res.gold = 0;
    G.factions.wei.strategist = name;
    G.cities.luoyang.prefect = name;
    G.genPost[name] = office;
    G.genLoyalty[name] = G.loyaltyAccum[name] = 30;
    setRetainers(name, 300, 'heavy');
    checkLoyaltyThresholds();
    const squad = (genName, troops) => ({ genName, troops, maxTroops: troops, morale: 80, type: 'heavy' });
    const solo = createUnit({ fac: 'wei', spawnCityId: 'luoyang', squads: [squad(name, 211)] });
    const joint = createUnit({ fac: 'wei', spawnCityId: 'luoyang', squads: [squad(name, 211), squad(ally, 177)] });
    G.units.push(solo, joint);
    G.selUnitId = solo.id;
    const poach = () => {
      const { executed, skipped, errors } = executeClaudeActions('shu', [{ type: 'poach', general: name }]);
      return { executed, skipped, unexpectedErrors: errors.filter(error => !error.startsWith('SKIP: ')) };
    };
    const poor = poach();
    const untouched = G.selUnitId === solo.id && G.genPost[name] === office && hasFacGen('wei', name);
    G.factions.shu.res.gold = 30000;
    Math.random = () => 0;
    const successful = poach();
    return {
      name, ally, poor, untouched, successful,
      holders: Object.keys(G.generals).filter(fid => hasFacGen(fid, name)),
      removed: !G.units.includes(solo),
      squads: joint.squads.map(sq => [sq.genName, sq.troops]),
      selected: G.selUnitId,
      duties: [G.factions.wei.strategist, G.cities.luoyang.prefect, G.genPost[name] ?? null],
      loyalty: [G.genLoyalty[name], G.loyaltyAccum[name]],
      retainers: getRetainers(name),
      origin: G.genOrigFac[name],
      source: G.genJoinSource[name],
    };
  });
  assert.deepEqual(result.poor, { executed: 0, skipped: 1, unexpectedErrors: [] });
  assert.equal(result.untouched, true);
  assert.deepEqual(result.successful, { executed: 1, skipped: 0, unexpectedErrors: [] });
  assert.deepEqual(result.holders, ['shu']);
  assert.equal(result.removed, true);
  assert.deepEqual(result.squads, [[result.ally, 177]]);
  assert.equal(result.selected, null);
  assert.deepEqual(result.duties, [null, null, null]);
  assert.deepEqual(result.loyalty, [60, 60]);
  assert.equal(result.retainers, 0);
  assert.equal(result.origin, 'wei');
  assert.equal(result.source, 'poach');
  return result;
}

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r9-people-appointments', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    console.log(JSON.stringify(await checkAppointments(page)));
    await page.reload();
    await start214ShuDirect(page);
    console.log(JSON.stringify(await checkPoach(page)));
    consoleCollector.assertClean();
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
