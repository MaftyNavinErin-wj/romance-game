'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

const run = battleCase('r133-military', async page => {
  const orders = await page.evaluate(() => {
    const { army, stage, at, field } = battleFixture;
    const next = hexNeighbors(...at(field))[0];
    const { q, r } = CITY_MAP.xuchang;
    const gate = hexNeighbors(q, r).find(p => !HEX_CITY[hkey(...at(p))] &&
      getHexMoveCost(...at(p), 'heavy') < 999 && !isWaterHex(...at(p)));
    _fastForward = false;
    const visibleNotifications = [];
    const notify = showNotif;
    showNotif = (message, kind) => { visibleNotifications.push(message); return notify(message, kind); };
    try {
      const denied = [];
      for (const [status, mobilizingTurns, locked] of [
        ['halt', 0, true], ['halt', 2, false], ['camp', 0, false], ['ambush', 0, false], ['siege', 0, false],
      ]) {
        const u = army('wei', '曹仁', 2000, { status, mobilizingTurns });
        stage(u);
        _marchAnimating = locked;
        const result = issueUnitMove(u, ...at(next), null, false);
        denied.push([result, u.status, u.mobilizingTurns, u.hq === field.col && u.hr === field.row, u.hexPath.length]);
      }
      _marchAnimating = false;
      const guard = army('wei', '曹仁', 2000, { pos: { col: q, row: r }, status: 'garrison' });
      const besieger = army('shu', '魏延', 1700, { pos: gate, status: 'siege', siegeTarget: 'xuchang' });
      stage(guard, besieger);
      denied.push([issueUnitMove(guard, ...at(gate), null, false), guard.status,
        guard.mobilizingTurns, guard.hq === q && guard.hr === r, guard.hexPath.length]);
      const scout = army('wei', '夏侯渊', 2000);
      stage(scout);
      denied.push([issueUnitMove(scout, ...at(field), null, false), scout.status, 0, true, scout.hexPath.length]);
      denied.push([issueUnitMove(scout, ...at(next), null, true, 'missing'), scout.status, 0, true, scout.hexPath.length]);

      const siegeFailures = [];
      launchSiegeAttack('missing');
      cancelUnitMove('missing');
      for (const target of ['missing', 'xuchang', 'chengdu']) {
        scout.status = 'siege';
        scout.siegeTarget = target;
        launchSiegeAttack(scout.id);
        siegeFailures.push([scout.status, scout.siegeTarget, scout._siegeTurnCount ?? 0, _pendingBattleConfirms.length]);
      }
      return { denied, siegeFailures, visibleNotifications };
    } finally {
      _marchAnimating = false;
      showNotif = notify;
    }
  });
  assert.deepEqual(orders.denied, [
    [false, 'halt', 0, true, 0], [false, 'halt', 2, true, 0], [false, 'camp', 0, true, 0],
    [false, 'ambush', 0, true, 0], [false, 'siege', 0, true, 0], [false, 'garrison', 0, true, 0],
    [false, 'halt', 0, true, 0], [false, 'halt', 0, true, 0],
  ]);
  assert.deepEqual(orders.siegeFailures, ['missing', 'xuchang', 'chengdu'].map(id => ['siege', id, 0, 0]));
  assert.deepEqual(orders.visibleNotifications, [
    '行军中，请稍候', '整备中，还需2旬', '扎营中，请先拔营', '埋伏中，请先解除', '围城中，请先撤围',
    '城池被围，无法自由出城。可在城池面板选择出城迎击', '已在目标位置', '所选目标无法攻击',
    '围城目标不存在', '目标已是己方城市', '当前无法对该城发起攻城',
  ]);

  const movement = await page.evaluate(() => {
    const { army, stage, at, field, tile } = battleFixture;
    const [near, beyond] = hexNeighbors(...at(field));
    const impassable = tile('impassable');
    const soldier = (fac, state) => army(fac, fac === 'wei' ? '张辽' : '魏延', 2200, { status: 'march', ...state });
    const snapshot = u => [u.status, u.hq, u.hr, u.hexPath.length, !!u._marchTarget];
    function move(u, ...others) {
      stage(u, ...others);
      processUnitMovement();
      return snapshot(u);
    }
    const spent = move(soldier('wei', { hexPath: [near], _apSpentThisTurn: true }));
    const noPath = move(soldier('wei', { hexPath: [] }));
    const blocked = [true, false].map(player => move(soldier(player ? 'wei' : 'shu', {
      hexPath: [impassable, beyond],
    })));
    const longWait = [true, false].map(player => {
      const fac = player ? 'wei' : 'shu';
      const side = soldier(fac, { hexPath: [near, impassable, beyond] });
      const friend = army(fac, '马谡', 2200, { pos: near });
      return move(side, friend);
    });
    const lastBlocked = move(soldier('shu', { hexPath: [near] }), army('shu', '马谡', 2200, { pos: near }));
    const { q, r } = CITY_MAP.chengdu;
    const cityPos = { col: q, row: r };
    const gate = hexNeighbors(q, r).find(p => !HEX_CITY[hkey(...at(p))] &&
      getHexMoveCost(...at(p), 'heavy') < 999 && !isWaterHex(...at(p)));
    const shuWei = G.diplo['shu-wei'];
    const weiShu = G.diplo['wei-shu'];
    shuWei.status = weiShu.status = 'neutral';
    const neutral = move(soldier('wei', { pos: gate, hexPath: [cityPos] }));
    const cityTargetChanged = move(soldier('wei', { pos: gate, hexPath: [cityPos], _marchTarget: {
      ...cityPos, cityId: 'chengdu', fac: 'wu', relation: 'enemy',
    } }));
    const occupant = army('wu', '黄盖', 2000, { pos: beyond });
    const unitTargetChanged = move(soldier('wei', { hexPath: [beyond], _marchTarget: {
      ...beyond, unitId: occupant.id, fac: 'shu',
    } }), occupant);
    const own = move(soldier('shu', { pos: gate, hexPath: [cityPos] }),
      army('shu', '马谡', 1000, { pos: cityPos, status: 'garrison' }));
    const nonCityWait = move(soldier('wei', { hexPath: [near, beyond] }),
      army('wei', '于禁', 2000, { pos: near }), army('wei', '丁奉', 2000, { pos: beyond }));
    const passage = [
      getFriendlyPassageStop(soldier('wei', {}), [cityPos], 20, 'heavy', true),
      (() => {
        _fastForward = true;
        const w = move(soldier('wei', { hexPath: [near, impassable, beyond] }), army('wei', '马谡', 2000, { pos: near }));
        _fastForward = false;
        return w;
      })(),
    ];
    const offTarget = move(soldier('shu', { hexPath: [near], _aiAmbushTarget: beyond }));
    return { spent, noPath, blocked, longWait, lastBlocked, neutral, cityTargetChanged, unitTargetChanged,
      own, nonCityWait, passage, offTarget, field: at(field), near: at(near), gate: at(gate), city: at(cityPos) };
  });
  const stationary = (status, steps) => [status, ...movement.field, steps, false];
  assert.deepEqual(movement.spent, stationary('march', 1));
  assert.deepEqual(movement.noPath, stationary('halt', 0));
  assert.deepEqual(movement.blocked, [stationary('halt', 0), stationary('halt', 0)]);
  assert.deepEqual(movement.longWait, [stationary('halt', 0), stationary('halt', 3)]);
  assert.deepEqual(movement.lastBlocked, stationary('halt', 0));
  assert.deepEqual(movement.neutral, ['halt', ...movement.gate, 0, false]);
  assert.deepEqual(movement.cityTargetChanged, movement.neutral);
  assert.deepEqual(movement.unitTargetChanged, stationary('halt', 0));
  assert.deepEqual(movement.own, ['garrison', ...movement.city, 0, false]);
  assert.deepEqual(movement.nonCityWait, stationary('march', 2));
  assert.deepEqual(movement.passage, ['blocked', stationary('halt', 3)]);
  assert.deepEqual(movement.offTarget, ['halt', ...movement.near, 0, false]);

  const battle = await page.evaluate(() => {
    const { army, stage, at, field, roll } = battleFixture;
    const squad = (genName, troops, morale = 80, maxTroops = troops) =>
      ({ genName, troops, morale, maxTroops, type: 'heavy' });
    const settle = (attackers, defenders, terrain = 'plain') => {
      stage(...attackers, ...defenders);
      roll(.99);
      return resolveBattle(attackers, defenders, terrain);
    };
    function skills(withSkills) {
      const a = army('wei', '黄盖', 6000, { squads: [squad('黄盖', 6000, 80, withSkills ? 9000 : 8000),
        squad('诸葛亮', 5500)] });
      const d = army('wu', null, 0, { squads: [squad('庞德', 600), squad('贺齐', 600),
        squad('王朗', 600), squad('汉献帝', 600)] });
      setIntimacy('庞德', '贺齐', withSkills ? -75 : -74);
      const report = settle([a], [d], 'forest');
      return { logs: report.skillLogs?.map(s => [s.gen, s.name]) ?? [],
        defATK: report.defATK, defDEF: report.defDEF, atkATK: report.atkATK,
        cleanup: [...a.squads, ...d.squads].every(sq => !('_xiaoyi_atk' in sq) && !('_defBonus' in sq)) };
    }
    const noDefense = settle([army('wei', '曹仁', 2000)], [army('shu', null, 0)]);
    const a = army('wei', '曹仁', 2000, { squads: [squad('曹仁', 1600), squad(null, 400)] });
    const d = army('shu', '马谡', 2000, { squads: [squad('马谡', 1600), squad(null, 400)] });
    G.factions.wei._postBuffs = {};
    stage(a, d);
    applyBattleExp(null);
    const missingActor = [a.exp, d.exp];
    applyBattleExp({ type: 'retreat', atkWins: true, atkFac: 'wei', _atkUnitIds: [] });
    missingActor.push(a.exp, d.exp);
    applyBattleExp({ type: 'battle', atkWins: true, atkFac: 'wei', defFac: 'shu',
      _atkUnitIds: [a.id], _defUnitIds: [d.id] });
    const experience = [a.exp, d.exp, getRetainers(null)];
    const weakened = army('wei', '曹仁', 0);
    const before = at(field);
    _doRetreat2Hex(weakened, []);
    const intact = army('wei', '曹仁', 2000, { status: 'march' });
    stage(intact);
    _doRetreat2Hex(intact, []);
    return { skillRows: [skills(false), skills(true)],
      noDefense: [noDefense.atkWins, noDefense.defTroops, noDefense.captureReports.length],
      missingActor, experience, expectedExp: [BATTLE_EXP.field_win, BATTLE_EXP.field_lose],
      terrain: fieldBattleTerrain([], null, false), odds: estimateWinRate([], []),
      retreat: [weakened.hq === before[0] && weakened.hr === before[1], intact.status,
        hexDist(...before, intact.hq, intact.hr), intact.movePath.length] };
  });
  const [below, active] = battle.skillRows;
  for (const row of [below, active]) {
    for (const skill of [['庞德', '抬棺'], ['贺齐', '平越'], ['王朗', '经义']]) {
      assert.ok(row.logs.some(([gen, name]) => gen === skill[0] && name === skill[1]), skill.join(' '));
    }
    assert.equal(row.cleanup, true);
  }
  assert.ok(!below.logs.some(([, name]) => name === '苦肉'));
  assert.ok(active.logs.some(([, name]) => name === '苦肉'));
  assert.ok(active.atkATK > below.atkATK);
  assert.ok(Math.abs(active.defATK - below.defATK * .92) <= 1);
  assert.ok(Math.abs(active.defDEF - below.defDEF * .92) <= 1);
  assert.deepEqual(battle.noDefense, [true, 0, 0]);
  assert.deepEqual(battle.missingActor, [0, 0, 0, 0]);
  assert.deepEqual(battle.experience, [...battle.expectedExp, 0]);
  assert.deepEqual([battle.terrain, battle.odds, battle.retreat], ['plain', .5, [true, 'halt', 1, 0]]);

  const siege = await page.evaluate(() => {
    const { army, stage, at, field, roll } = battleFixture;
    const city = G.cities.chengdu;
    const { q: col, r: row } = CITY_MAP[city.id];
    const gate = hexNeighbors(col, row).filter(p => !HEX_CITY[hkey(...at(p))] &&
      getHexMoveCost(...at(p), 'heavy') < 999 && !isWaterHex(...at(p)));
    const watch = army('shu', '魏延', 2200, { pos: { col, row }, status: 'garrison' });
    const a = army('wei', '曹真', 2000, { pos: gate[0], status: 'siege', siegeTarget: city.id });
    const b = army('wei', '曹洪', 1700, { pos: gate[1], status: 'siege', siegeTarget: city.id });
    const distant = Object.keys(HEX_TERRAIN).map(hparse).find(p => !HEX_CITY[hkey(...at(p))] &&
      getTerrainAt(...at(p)) === 'plain' && hexDist(col, row, ...at(p)) > 3);
    const displaced = army('wei', '于禁', 2200, { pos: distant, status: 'siege', siegeTarget: city.id });
    const justArrivedOutside = army('shu', '马超', 2000, { pos: field, status: 'garrison', _arrivedThisTurn: true });
    G.diplo['shu-wei'].status = G.diplo['wei-shu'].status = 'enemy';
    city.garrison = 50000;
    city.siegeDecay = 0;
    _fastForward = true;
    const defRows = [];
    for (const [units, duplicate] of [[[a], false], [[watch, displaced], false], [[watch, a], true]]) {
      stage(...units);
      _aiBattleProcessedThisTurn.clear();
      if (duplicate) _aiBattleProcessedThisTurn.add('sortie|shu|' + city.id);
      aiDefenderDecision('shu');
      defRows.push([_battleReports.length, _pendingBattleConfirms.length, watch.status, watch.hq, watch.hr]);
    }
    _aiBattleProcessedThisTurn.clear();
    stage(a, b, displaced, watch);
    roll(.5);
    city.siegeDecay = .69;
    aiDoSiege('wei');
    const waits = [_battleReports.length, a._siegeTurnCount ?? 0, b._siegeTurnCount ?? 0, displaced._siegeTurnCount ?? 0];
    const idle = army('wei', '张辽', 2400);
    const before = [idle.status, idle.hq, idle.hr, idle.siegeTarget ?? null];
    _aiTrySiege(idle, 'xuchang', 'wei');
    _aiTrySiege(idle, 'missing', 'wei');
    const after = [idle.status, idle.hq, idle.hr, idle.siegeTarget ?? null];

    if (!hasFacGen('wei', '刘晔')) G.generals.wei.push({ name: '刘晔' });
    const savedPost = G.genPost['刘晔'];
    stage(a, watch, justArrivedOutside);
    const comparisons = [];
    for (const [name, court] of [['曹洪', false], ['曹真', false], ['曹真', true]]) {
      a.squads[0].genName = name;
      if (court) G.genPost['刘晔'] = ALL_POSTS[0].name;
      else delete G.genPost['刘晔'];
      city.siegeDecay = 0;
      processSiegeDecay();
      comparisons.push(city.siegeDecay);
    }
    if (savedPost !== undefined) G.genPost['刘晔'] = savedPost;
    else delete G.genPost['刘晔'];
    const decayTurns = a._siegeTurnCount;
    watch._arrivedThisTurn = true;
    processSiegeDecay();

    const outpost = army('wu', '马谡', 2100, { pos: gate[0], status: 'camp' });
    const attacker = army('wei', '夏侯渊', 12000, { pos: gate[1] });
    stage(attacker, outpost);
    roll(.99);
    autoResolvePendingBattle({ playerSide: [attacker], enemySide: [outpost],
      campBattle: true, campRole: 'attacker', nodeLabel: '营寨测试' });
    const campReport = _battleReports[0];
    return { defRows, cityPos: [col, row], waits, before, after, comparisons, decayTurns,
      reinforcedDecay: city.siegeDecay, camp: [campReport?.type, campReport?.playerWasAttacker, _battleReports.length] };
  });
  assert.deepEqual(siege.defRows, Array(3).fill([0, 0, 'garrison', ...siege.cityPos]));
  assert.deepEqual(siege.waits, [0, 0, 0, 0]);
  assert.deepEqual(siege.after, siege.before);
  const decay = rate => 1 - Math.exp(-.35 * .3 * rate);
  siege.comparisons.forEach((actual, index) => {
    assert.ok(Math.abs(actual - decay([1, 1.2, 1.32][index])) < 1e-12);
  });
  assert.equal(siege.decayTurns, 3);
  assert.equal(siege.reinforcedDecay, 0);
  assert.deepEqual(siege.camp, ['camp', true, 1]);
});

module.exports = { run };
