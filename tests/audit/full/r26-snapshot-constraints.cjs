'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r26-snapshot-constraints', context => context.route(/^https?:\/\//, route => route.abort()));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await start214ShuViaClicks(page);
    const result = await page.evaluate(() => {
      const fac = G.factions.wei;
      const home = G.cities.xuchang;
      const garrison = createUnit({
        fac: 'wei', spawnCityId: home.id,
        squads: [{genName: '张辽', type: 'heavy', troops: 4000, maxTroops: 4000, morale: 80}],
      });
      const marching = createUnit({
        fac: 'wei', spawnCityId: home.id,
        squads: [{genName: '徐晃', type: 'light', troops: 3000, maxTroops: 3000, morale: 60}],
      });
      Object.assign(garrison, {status: 'garrison', mobilizingTurns: 2});
      Object.assign(marching, {status: 'march', hexPath: [{q: marching.hq + 1, r: marching.hr}], movePath: []});
      G.units = [garrison, marching];
      G.turn = 21;
      home.siegeDecay = 0.2;
      home.pop = 90000;
      home.buildQueue = [{id: 'farm', turnsLeft: 2}];
      const ids = Object.keys(TECH_TREE);
      fac._tech = {current: {techId: ids[0], turnsLeft: 3, genName: '司马懿'}, researched: new Set([ids[1]])};
      Object.assign(fac.res, {gold: 400, iron: 170, wood: 140});
      G.strategyCD.wei.scout = 2;
      G.factions.nanman._eliminated = true;
      for (const k of ['wei-shu', 'shu-wei']) G.diplo[k] = {status: 'enemy', rel: 0, _warDeclaredTurn: 20,
        _claimPrep: {type: 'blood_feud', turnsLeft: 1}};
      _claudeAI._strategyMemory.wei = {strategy_intent: '稳住战线', intent_set_turn: 20,
        war_journal: [{turn: 9, event: 'old event'}, {turn: 20, event: 'recent event'}]};
      const strategic = getGameState('wei');
      const tactical = _buildDeltaSnapshot('wei');
      const absent = getGameState('unknown-faction');
      return {strategic, tactical, absent, ids};
    });
    const {strategic, tactical, ids} = result;
    assert.equal(result.absent, null);
    assert.equal(strategic.cities.find(c => c.id === 'xuchang').siege, '20%');
    assert.equal(strategic.armies.find(a => a.leader === '张辽').mob, 2);
    assert.equal(strategic.gen_summary.in_army, 2);
    assert.ok(strategic.diplo.every(d => d.fid !== 'nanman'));
    const enemy = strategic.diplo.find(d => d.fid === 'shu');
    assert.deepEqual([enemy.st, enemy.war_t, enemy.prep], ['enemy', 1, 'blood_feud(1)']);
    assert.equal(strategic.tech.cur, ids[0]);
    assert.equal(strategic.tech.done, ids[1]);
    assert.ok((strategic.tech.avail || '').split(',').every(id => !ids.slice(0, 2).includes(id)));
    assert.equal(strategic.schemes.scout_targets, undefined);
    assert.equal(tactical.scout_targets, undefined);
    for (const msg of ['金400不足征兵(需720+)', '建造队列满:xuchang', '侦察CD剩2旬', '金不足送礼(需500+)', '铁170偏低', '木140偏低']) {
      assert.ok(tactical.constraints.includes(msg), JSON.stringify(tactical.constraints));
    }
    assert.deepEqual(tactical.pending, ['张辽部: 集结中(剩2旬)', '徐晃部: 行军→未知', 'xuchang建farm(剩2旬)', '研究' + ids[0] + '(剩3旬)']);
    assert.deepEqual(tactical.since_last_turn.recent_events, ['recent event']);
    assert.deepEqual(strategic.strategy_context.war_journal.map(j => j.event), ['recent event']);

    // An eliminated faction can still be inspected from a previously opened diagnostic panel.
    const empty = await page.evaluate(() => {
      const fid = 'wei';
      for (const city of Object.values(G.cities)) {
        if (city.fac === fid) city.fac = 'shu';
      }
      G.generals.wei = [];
      G.units = [];
      G.factions.wei._eliminated = true;
      G.factions.wei._tech = null;
      G.factions.wei.ethos = null;
      G.factions.wei.res.gold = 900;
      G.factions.wei.strategist = null;
      G.strategyCD.wei.scout = 0;
      G.fog.wei = {};
      G.fogSnap.wei = {};
      G.wildPool = ['removed-general'];
      return {full: getGameState(fid), delta: _buildDeltaSnapshot(fid)};
    });
    assert.deepEqual(empty.full.cities, []);
    assert.deepEqual(empty.full.armies, []);
    assert.deepEqual(empty.full.generals, []);
    assert.equal(empty.full.econ.gnet, 0);
    assert.equal(empty.full.econ.fnet, 0);
    assert.equal(empty.full.tech.done, '-');
    assert.equal(empty.full.ethos, undefined);
    assert.equal(empty.full.wild, undefined);
    assert.equal(empty.delta.ethos, undefined);
    assert.equal(empty.delta.scout_targets, undefined);
    assert.deepEqual(empty.delta.pending, []);
    assert.ok(empty.full.constraints.includes('无闲置武将可征兵'));
    assert.ok(empty.full.constraints.includes('当前无城可建造(资源不足或队列/槽位满)'));

    assert.deepEqual(errors, []);
    console.log('PASS strategic and tactical snapshots reflect queues, military posture, constraints and hidden targets');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
