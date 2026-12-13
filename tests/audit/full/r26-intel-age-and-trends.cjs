'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r26-intel-age-and-trends', context => context.route(/^https?:\/\//, route => route.abort()));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await start214ShuViaClicks(page);
    const result = await page.evaluate(() => {
      const fid = 'wei';
      const troop = (fac, spawnCityId, genName, troops) => createUnit({
        fac, spawnCityId, squads: [{genName, type: 'heavy', troops, maxTroops: troops, morale: 80}],
      });
      const late = troop('shu', 'chengdu', '赵云', 8000);
      const visible = troop('wu', 'jianye', '甘宁', 13000);
      const unknown = troop('wu', 'jianye', undefined, 500);
      G.units = [late, visible, unknown];
      G.turn = 51;
      G.fog.wei = {[hkey(visible.hq, visible.hr)]: FOG_VISIBLE};
      G.fogSnap.wei = {
        jianye: {fac: 'wu', turn: 51},
        chengdu: {fac: 'shu', turn: 45},
        xuchang: {fac: 'wei', turn: 49},
        luoyang: {fac: 'none', turn: 48},
        'removed-city': {fac: 'shu', turn: 48},
      };
      const oldLosses = Array.from({length: 9}, (_, i) => ({city: 'chengdu', turn: i + 1, toFac: 'shu'}));
      _claudeAI._intelHistory.wei = {
        lastSeen: {'赵云': {turn: 44, troops: 8000, loc: 'chengdu', fac: 'shu'},
          '虚构武将': {turn: 40, troops: 9000, loc: 'xuchang', fac: 'shu'}},
        visibleTrend: {
          shu: Array.from({length: 12}, (_, i) => ({turn: 39 + i, total: 8000})),
          wu: [{turn: 49, total: 1000}, {turn: 50, total: 1800}],
        },
        lostCities: [...oldLosses, {city: 'xuchang', turn: 46, toFac: 'wu'}],
      };
      _claudeAI._lastSnapshot.wei = {turn: 50, myCityIds: ['xuchang', 'chengdu', 'removed-city']};
      _claudeAI._strategyMemory.wei = {strategy_intent: '守边', war_journal: [], recent_actions: []};
      _updateIntelHistory(fid);
      const history = _claudeAI._intelHistory.wei;
      const snapshot = getGameState(fid);
      const strategic = _isStrategicTurn(fid);
      return {warn: snapshot.intel_warnings, estimates: snapshot.fog_estimates,
        fogCities: snapshot.fog_cities, seen: history.lastSeen, losses: history.lostCities,
        trend: history.visibleTrend.shu, strategic,
        journal: _claudeAI._strategyMemory.wei.war_journal};
    });
    assert.equal(result.seen['甘宁'].turn, 51);
    assert.equal(result.seen['赵云'].turn, 44);
    assert.equal(result.trend.length, 12);
    assert.deepEqual(result.trend.at(-1), {turn: 51, total: 0});
    assert.deepEqual(result.losses.at(-1), {city: 'chengdu', turn: 51, toFac: 'shu'});
    assert.equal(result.losses.length, 10);
    assert.match(result.journal.at(-1).event, /失守成都/);
    assert.equal(result.strategic, true);
    for (const signal of [/赵云部.*7旬未见/, /兵力.*8000降至约0/, /兵力.*1000增至约13500/, /近2城连续失守/]) {
      assert.ok(result.warn.some(w => signal.test(w)), JSON.stringify(result.warn));
    }
    assert.ok(result.warn.every(w => !w.includes('虚构武将')));
    assert.deepEqual(result.fogCities, [{id: 'chengdu', last_fac: 'shu', stale: 6}]);
    const estimates = Object.fromEntries(result.estimates.map(e => [e.fid, e]));
    assert.equal(estimates.shu.confidence, 'high');
    assert.equal(estimates.wu.unaccounted, '较少');

    const strategic = await page.evaluate(() => {
      const fid = 'wei';
      const turn = 55;
      G.turn = turn;
      delete _claudeAI._intelHistory[fid];
      _claudeAI._strategyMemory[fid] = {strategy_intent: '继续守边', war_journal: []};
      const read = () => _isStrategicTurn(fid);
      const periodic = read();
      G.turn = turn + 1;
      for (const other of getScenarioFactions().filter(id => id !== fid)) {
        for (const key of ['wei-' + other, other + '-wei']) {
          G.diplo[key] = {status: 'neutral', rel: 30};
        }
      }
      const quiet = read();
      G.diplo['shu-wei'] = {status: 'enemy', rel: 15, _warDeclaredTurn: G.turn};
      const declared = read();
      G.turn++;
      const after = read();
      return {periodic, quiet, declared, after};
    });
    assert.deepEqual(strategic, {periodic: true, quiet: false, declared: true, after: false});

    assert.deepEqual(errors, []);
    console.log('PASS AI reads recent intelligence, prunes old history and triggers strategic replanning');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
