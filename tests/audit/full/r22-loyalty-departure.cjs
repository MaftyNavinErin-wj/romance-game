'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r22-loyalty-departure', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const state = await page.evaluate(() => {
      const fid = 'shu';
      const generals = G.generals[fid].filter(g => g.role !== 'ruler');
      const [leaver, recent, skeptical] = generals;
      const faith = generals.find(g => g !== leaver && g !== recent && g !== skeptical && getGenMeta(g.name).values?.includes('忠义'));
      const ordinary = generals.find(g => g !== leaver && g !== recent && g !== skeptical && !getGenMeta(g.name).values?.includes('忠义'));
      G.turn = 50;
      G.generals.legacy = [];
      G.recruitableGens = undefined;
      G.loyaltyAccum = undefined;
      processLoyalty();
      const restored = generals.every(g => Number.isFinite(G.loyaltyAccum[g.name]));
      const missing = { roster: G.generals.legacy.slice(), average: getAvgFactionMod('legacy', 'founding') };
      const oldIntimacy = G.intimacy;
      G.intimacy = undefined;
      const emptyIntimacy = getIntimacy(recent.name, leaver.name);
      checkIntimacyThresholds();
      setIntimacy(recent.name, leaver.name, 21);
      const symmetric = getIntimacy(leaver.name, recent.name);
      G.intimacy = oldIntimacy;
      for (const g of [faith, ordinary]) G.genLoyalty[g.name] = G.loyaltyAccum[g.name] = 60;
      applyLoyaltyEvent(fid, 'scouting', { lostRatio: 1 });
      const unaffected = [faith, ordinary].map(g => G.genLoyalty[g.name]);
      delete G.loyaltyAccum[ordinary.name];
      applyLoyaltyEvent(fid, 'battle_loss', { lostRatio: 2 });
      const punished = [faith, ordinary].map(g => [G.genLoyalty[g.name], G.loyaltyAccum[g.name]]);
      const oldPool = getAllWildGenDefs().map(g => g.name).filter(name => !hasFacGen(fid, name)).slice(0, WILD_POOL_SIZE);
      G.wildPool = oldPool.slice();
      G.recruitableGens = undefined;
      G.cities.chengdu.prefect = leaver.name;
      G.factions[fid].strategist = leaver.name;
      G.genPost[leaver.name] = ALL_POSTS[0].name;
      G.genFactionMod[leaver.name] = -2;
      G.genFactionModLog[leaver.name] = [];
      const unit = createUnit({ fac: fid, spawnCityId: 'chengdu',
        squads: [{ genName: leaver.name, troops: 200, maxTroops: 200, morale: 80, type: 'heavy' }] });
      G.units = [unit];
      G.selUnitId = unit.id;
      for (const [g, loyalty, joinTurn] of [[leaver, 24, 41], [recent, 24, 42], [skeptical, 30, 41]]) {
        G.genLoyalty[g.name] = G.loyaltyAccum[g.name] = loyalty;
        G.genJoinTurn[g.name] = joinTurn;
      }
      checkLoyaltyThresholds();
      const firstRecord = { ...G.recruitableGens[skeptical.name] };
      const leaverDef = getWildGenDef(leaver.name);
      const leaverOrigin = [leaverDef.defectedFrom, leaverDef.defectedTurn, leaverDef.minTurn];
      const cleared = [G.cities.chengdu.prefect, G.factions[fid].strategist, G.genPost[leaver.name] ?? null,
        G.selUnitId, G.units.length, G.genFactionMod[leaver.name] ?? null, G.genFactionModLog[leaver.name] ?? null];
      const afterFirst = { pool: G.wildPool.slice(), recent: hasFacGen(fid, recent.name) };
      checkLoyaltyThresholds();
      const repeated = { pool: G.wildPool.slice(), record: { ...G.recruitableGens[skeptical.name] } };
      G.turn++;
      G.genLoyalty[skeptical.name] = 90;
      checkLoyaltyThresholds();
      return { restored, unaffected, punished, firstRecord, cleared, leaverOrigin, afterFirst, repeated, oldPool,
        missing, emptyIntimacy, symmetric,
        leaver: leaver.name, recent: recent.name, recentlyDeparted: !hasFacGen(fid, recent.name),
        notListed: !G.recruitableGens[skeptical.name], finalPool: G.wildPool.slice() };
    });
    assert.equal(state.restored, true);
    assert.deepEqual(state.missing, { roster: [], average: 6 });
    assert.deepEqual([state.emptyIntimacy, state.symmetric], [0, 21]);
    assert.deepEqual(state.unaffected, [60, 60]);
    assert.deepEqual(state.punished, [[56, 56], [52, 52]]);
    assert.deepEqual(state.firstRecord, { fid: 'shu', since: 50 });
    assert.deepEqual(state.cleared, [null, null, null, null, 0, null, null]);
    assert.deepEqual(state.leaverOrigin, ['shu', 50, 50]);
    assert.deepEqual(state.afterFirst, { pool: [...state.oldPool.slice(1), state.leaver], recent: true });
    assert.deepEqual(state.repeated, { pool: state.afterFirst.pool, record: state.firstRecord });
    assert.equal(state.recentlyDeparted, true);
    assert.equal(state.notListed, true);
    assert.deepEqual(state.finalPool, [...state.afterFirst.pool.slice(1), state.recent]);
    console.log('PASS loyalty loss distinguishes allegiance, probation and wild-pool replacement');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
