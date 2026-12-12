'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r8-ai-costs');
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = 'wei', target = 'shu', other = 'wu';
      const fac = G.factions[fid];
      const cd = G.strategyCD[fid];
      const city = G.cities.xuchang;
      const relation = issuer => G.diplo[issuer + '-' + (issuer === fid ? target : other)];
      const state = () => ({ ...fac.res });
      const pair = kind => {
        for (const key of [fid + '-' + target, target + '-' + fid]) {
          Object.assign(G.diplo[key], { status: kind, rel: 80 });
        }
        delete G['_diploCD_' + fid + '_' + target];
      };
      const order = (type, fields = {}) => executeClaudeActions(fid, [{ type, ...fields }]).executed;
      Object.assign(fac.res, { gold: 10000, wood: 10000, iron: 10000, food: 10000 });
      city.buildQueue = [];
      city.buildings = { market: 1 };
      const before = state();
      const market = BLDS.market.levels[1];
      const built = order('build', { city: city.id, building: 'market' });
      const duplicate = order('build', { city: city.id, building: 'market' });
      const afterBuild = state();

      Math.random = () => 0;
      pair('neutral');
      const allied = order('propose_alliance', { target });
      const allyStatus = relation(fid).status;
      const allyGold = fac.res.gold;
      const broke = order('break_alliance', { target });
      const brokeStatus = relation(fid).status;
      const repeatBreak = order('break_alliance', { target });
      pair('enemy');
      const armistice = order('diplo_armistice', { target });
      const peaceStatus = relation(fid).status, peaceGold = fac.res.gold;
      pair('enemy');
      Math.random = () => 0.999999;
      const failed = order('diplo_armistice', { target });
      const failedStatus = relation(fid).status, failedGold = fac.res.gold;

      Object.assign(relation(target), { status: 'neutral', rel: 50 });
      Object.assign(G.diplo[other + '-' + target], { status: 'neutral', rel: 50 });
      Math.random = () => 0;
      const two = order('scheme_two_tigers', { targetA: target, targetB: other });
      const twoState = { gold: fac.res.gold, rel: relation(target).rel, cd: cd.twoTigers };
      const wolf = order('scheme_drive_wolf', { targetA: target, targetB: other });
      const wolfState = { gold: fac.res.gold, status: relation(target).status, cd: cd.driveWolf };
      const victim = G.generals[target].find(g => g.role !== 'ruler');
      const loyalty = G.genLoyalty[victim.name];
      const spy = order('scheme_spy', { target, general: victim.name });
      const spyState = { gold: fac.res.gold, loyalty: G.genLoyalty[victim.name], cd: cd.spy };

      const scoutCity = Object.values(G.cities).find(candidate => candidate.fac !== fid &&
        candidate.fac !== 'none' && Object.values(G.cities).some(owned => owned.fac === fid &&
          (ROAD_ADJ[owned.id] || []).includes(candidate.id)));
      const scout = order('scheme_scout', { city: scoutCity.id });
      const scoutState = { gold: fac.res.gold, cd: cd.scout,
        revealed: G.scoutReveals.some(r => r.fid === fid && r.cityId === scoutCity.id && r.expiresAt === G.turn + 3) };
      const repeatScout = order('scheme_scout', { city: scoutCity.id });

      const resupply = !!G._facResupply?.[fid];
      const toggled = order('toggle_resupply');
      const policy = order('set_reinforce_policy', { policy: 'elit' });
      return { built, duplicate, market, before, afterBuild, allied, allyStatus, allyGold, broke, brokeStatus,
        repeatBreak, armistice, peaceStatus, peaceGold, failed, failedStatus, failedGold, two, twoState,
        wolf, wolfState, spy, spyState, loyalty, scout, scoutState, repeatScout, resupply, toggled, policy,
        currentResupply: G._facResupply[fid], currentPolicy: fac.policyId };
    });

    assert.equal(result.built, 1);
    assert.equal(result.duplicate, 0);
    const afterBuild = { ...result.before };
    for (const [resource, cost] of Object.entries(result.market.c)) afterBuild[resource] -= cost;
    assert.deepEqual(result.afterBuild, afterBuild);
    assert.deepEqual([result.allied, result.allyStatus, result.allyGold], [1, 'ally', afterBuild.gold - 500]);
    assert.deepEqual([result.broke, result.brokeStatus, result.repeatBreak], [1, 'neutral', 0]);
    assert.deepEqual([result.armistice, result.peaceStatus, result.peaceGold], [1, 'neutral', result.allyGold - 1000]);
    assert.deepEqual([result.failed, result.failedStatus, result.failedGold], [1, 'enemy', result.peaceGold - 300]);
    assert.equal(result.two, 1);
    assert.deepEqual(result.twoState, { gold: result.failedGold - 800, rel: 30, cd: 8 });
    assert.equal(result.wolf, 1);
    assert.deepEqual(result.wolfState, { gold: result.twoState.gold - 1500, status: 'enemy', cd: 12 });
    assert.equal(result.spy, 1);
    assert.deepEqual(result.spyState, { gold: result.wolfState.gold - 1200, loyalty: result.loyalty - 15, cd: 8 });
    assert.equal(result.scout, 1);
    assert.deepEqual(result.scoutState, { gold: result.spyState.gold - 800, cd: 6, revealed: true });
    assert.equal(result.repeatScout, 0);
    assert.equal(result.toggled, 1);
    assert.equal(result.currentResupply, !result.resupply);
    assert.equal(result.policy, 1);
    assert.equal(result.currentPolicy, 'elit');
    console.log('PASS AI building, diplomacy, schemes and policies write the expected state and exact costs');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
