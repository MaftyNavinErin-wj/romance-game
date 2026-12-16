'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r60-battle-edges', async page => {
  const result = await page.evaluate(() => {
    const { army, at, field, stage, roll } = battleFixture;
    const point = unit => [unit.hq, unit.hr];
    const cityPoint = id => ({ col: CITY_MAP[id].q, row: CITY_MAP[id].r });
    const key = p => hkey(...at(p));
    const neighbors = p => hexNeighbors(...at(p));
    const plainNeighbor = p => neighbors(p).find(t => !HEX_CITY[key(t)] && getTerrainAt(...at(t)) === 'plain');
    const enemy = plainNeighbor(field);
    const snapshot = u => ({
      point: point(u), troops: getUnitTroops(u), status: u.status,
      siege: u.siegeTarget ?? null, hexPath: u.hexPath, movePath: u.movePath,
      retreated: u._retreatedThisTurn === true,
    });

    function pursuit(landInFriendlyCity, troops) {
      const origin = landInFriendlyCity ? cityPoint('xuchang') : field;
      G.cities.shangyong.fac = 'shu';
      G.cities.xuchang.fac = 'wei';
      const start = neighbors(origin).find(p => !HEX_CITY[key(p)] && !isWaterHex(...at(p)));
      const flee = army('shu', '魏延', troops, { pos: origin, status: 'march',
        hexPath: [start], movePath: ['chengdu'] });
      const chase = army('wei', '张辽', 4000, { pos: start, status: 'siege', siegeTarget: 'shangyong',
        _siegeTurnCount: 3, hexPath: [origin], movePath: ['shangyong'] });
      stage(flee, chase);
      roll(0.5);
      doRetreat([flee], [chase], 'partial');
      return { origin: at(origin), flee: snapshot(flee), chase: snapshot(chase) };
    }

    function contact(adjacent) {
      _pendingBattleConfirms.length = 0;
      _aiBattleProcessedThisTurn.clear();
      _fastForward = true;
      const attacker = army('wei', '张辽', 3200);
      const target = army('shu', '魏延', 3200, { pos: adjacent ? enemy : cityPoint('chengdu') });
      stage(attacker, target);
      const before = [snapshot(attacker), snapshot(target)];
      const triggered = aiInitiateBattle(attacker, target);
      const conf = _pendingBattleConfirms.shift();
      return { before, after: [snapshot(attacker), snapshot(target)], triggered: Boolean(triggered),
        queued: Boolean(conf), correctTarget: Boolean(conf?.enemySide.includes(target)) };
    }

    function officerVictory(existingCount, wins) {
      if (existingCount === undefined) delete G.genWinCount;
      else G.genWinCount = { 韩当: existingCount };
      const attack = army('wu', '韩当', wins ? 5500 : 120);
      const guard = army('shu', '魏延', wins ? 120 : 5500, { pos: enemy });
      stage(attack, guard);
      roll(0.99);
      const report = resolveBattle([attack], [guard], 'plain');
      return { won: report.atkWins, count: G.genWinCount?.韩当 ?? null };
    }


    function campPace(fast) {
      _fastForward = fast;
      _aiBattleProcessedThisTurn.clear();
      const [approach, camp] = battleAudit.positions;
      const attack = army('shu', '张飞', 9000, { pos: approach });
      const guard = army('wu', '甘宁', 2600, { pos: camp, status: 'camp' });
      G.diplo['shu-wu'].status = G.diplo['wu-shu'].status = 'enemy';
      stage(attack, guard);
      roll(0.2);
      const initiated = aiInitiateBattle(attack);
      const report = _battleReports[0];
      const queue = _pendingBattleAnimations[0];
      return { initiated, mode: report?.mode, won: report?.atkWins, reports: _battleReports.length,
        animations: _pendingBattleAnimations.length, linked: queue?.report === report,
        positions: queue ? [queue.posSnap[attack.id], queue.posSnap[guard.id]] : [],
        before: [approach, camp].map((p, i) => ({ hq: p.col, hr: p.row, troops: i === 0 ? 9000 : 2600 })),
        troops: [getUnitTroops(attack), getUnitTroops(guard)] };
    }

    function foreignWinner(hasRoute) {
      const city = cityPoint('xuchang');
      const next = neighbors(city).find(p => !isWaterHex(...at(p)) && !HEX_CITY[key(p)]);
      const unit = army('shu', '魏延', 8000, { pos: city, status: 'march',
        _retreatedThisTurn: true, hexPath: hasRoute ? [next] : [], movePath: ['chengdu'] });
      const foe = army('wei', '张辽', 1, { pos: next, _retreatedThisTurn: true });
      G.cities.xuchang.fac = 'wei';
      G.diplo['shu-wei'].status = G.diplo['wei-shu'].status = 'enemy';
      stage(unit, foe);
      roll(0.99);
      _resolveBattleEngagement([foe], [unit], '异主城撤离野战');
      return { won: _battleReports[0]?.atkWins === false, foeRemoved: !G.units.includes(foe),
        city: at(city), next, settled: snapshot(unit) };
    }

    function fieldRole(playerAttacks, naval) {
      const water = battleFixture.tile('water', p => neighbors(p).some(n => getTerrainAt(...at(n)) === 'water'));
      const harbor = neighbors(water).find(n => getTerrainAt(...at(n)) === 'water');
      const winner = army('wei', '张辽', 6500, { pos: naval ? harbor : field, _retreatedThisTurn: false });
      const loser = army('shu', '魏延', 4300, { pos: naval ? water : enemy, _retreatedThisTurn: false });
      stage(winner, loser);
      _aiBattleProcessedThisTurn.clear();
      _fastForward = true;
      roll(0.99);
      const triggered = playerAttacks ? aiInitiateBattle(winner, loser) : aiInitiateBattle(loser, winner);
      const conf = _pendingBattleConfirms.shift();
      if (conf) autoResolvePendingBattle(conf);
      const report = _battleReports[0];
      return { triggered, wasAttacker: conf?.playerIsAttacker, fought: report?.type, naval: report?.isNaval === true,
        won: report?.atkWins === playerAttacks, troopTypes: [winner.squads[0].type, loser.squads[0].type],
        troops: [getUnitTroops(winner), getUnitTroops(loser)], loserRetreated: loser._retreatedThisTurn === true };
    }

    function directionalWar(missingReverse) {
      G.diplo['wei-shu'] = { status: 'neutral', rel: 50, _brokenAllyTurn: G.turn };
      if (missingReverse) delete G.diplo['shu-wei'];
      else G.diplo['shu-wei'] = { status: 'neutral', rel: 50 };
      const attack = army('wei', '张辽', 3200);
      const guard = army('shu', '魏延', 3200, { pos: enemy, _retreatedThisTurn: true });
      stage(attack, guard);
      roll(0.99);
      _resolveBattleEngagement([attack], [guard], '单向关系宣战');
      const link = dir => {
        const r = G.diplo[dir];
        return r ? [r.status, r._warDeclaredTurn === G.turn, r._betrayal === true] : null;
      };
      return { report: _battleReports[0]?.type, forward: link('wei-shu'), reverse: link('shu-wei'),
        cooldown: [G._diploCD_wei_shu, G._diploCD_shu_wei] };
    }


    function siegeSkill(gen, cityId) {
      const city = G.cities[cityId];
      city.fac = 'shu';
      city.garrison = 600;
      const gate = cityPoint(cityId);
      const front = neighbors(gate).find(p => !isWaterHex(...at(p)) && !HEX_CITY[key(p)]);
      const attack = army('wei', null, 800, { pos: front, status: 'siege', siegeTarget: cityId });
      const guard = army('shu', gen, 6000, { pos: gate, status: 'garrison' });
      stage(attack, guard);
      roll(0.99);
      const baseBattle = resolveBattle;
      let initialized = null;
      resolveBattle = (...args) => {
        const report = baseBattle(...args);
        initialized = report.skillLogs === null;
        return report;
      };
      let report;
      try {
        report = resolveSiegeBattle([attack], [guard], city, city.name);
      } finally {
        resolveBattle = baseBattle;
      }
      return { won: report?.atkWins, skills: report?.skillLogs?.map(s => s.name) ?? [],
        cleaned: attack.squads.every(s => !s._xiaoyi_atk) && guard.squads.every(s => !s._defBonus),
        owner: city.fac, guardTroops: getUnitTroops(guard), garrison: city.garrison,
        attackRetires: !G.units.includes(attack) || (attack.siegeTarget == null && attack.status === 'halt'),
        initialized };
    }

    function unavailableOrders() {
      G.playerFac = 'wei';
      const unit = army('wei', '张辽', 3200);
      stage(unit);
      const before = snapshot(unit);
      const originalFac = G.factions.wei;
      delete G.factions.wei;
      setCamp(unit.id);
      const aiCamp = _execSetCamp('wei', { leader: '张辽' });
      G.factions.wei = originalFac;
      const ring = neighbors(field);
      const terrain = ring.map(p => HEX_TERRAIN[key(p)]);
      ring.forEach(p => { HEX_TERRAIN[key(p)] = 'impassable'; });
      const aiMove = _execMove('wei', { leader: '张辽', target: 'xuchang' });
      ring.forEach((p, i) => { HEX_TERRAIN[key(p)] = terrain[i]; });
      G.cities.invalidCity = { id: 'invalidCity', name: '无棋盘数据城' };
      const undefinedMap = _execMove('wei', { leader: '张辽', target: 'invalidCity' });
      delete G.cities.invalidCity;

      const existingCities = Object.values(G.cities).filter(city => city.fac === 'wei');
      existingCities.forEach(city => { city.fac = 'shu'; });
      const modal = document.getElementById('genericModal');
      const modalStyle = modal.style.display;
      billetUnit(unit.id);
      existingCities.forEach(city => { city.fac = 'wei'; });
      return { aiCamp, aiMove, undefinedMap, before, after: snapshot(unit), modalOpened: modal.style.display !== modalStyle,
        unitsRetained: G.units.includes(unit), reports: _battleReports.length };
    }

    return { pursuitCity: pursuit(true, 0), pursuitField: pursuit(false, 1000),
      disconnected: contact(false), connected: contact(true),
      firstWin: officerVictory(undefined, true), laterWin: officerVictory(3, true),
      loss: officerVictory(undefined, false), unavailable: unavailableOrders(),
      normalCamp: campPace(false), fastCamp: campPace(true),
      foreignRoute: foreignWinner(true), foreignIdle: foreignWinner(false),
      attacker: fieldRole(true, false), defender: fieldRole(false, true),
      directional: directionalWar(true), bilateral: directionalWar(false),
      xusheng: siegeSkill('徐盛', 'xiangyang'), wenpin: siegeSkill('文聘', 'xiangyang'),
      outsideJing: siegeSkill('文聘', 'chengdu') };
  });

  const { pursuitCity, pursuitField, connected, disconnected, firstWin, laterWin, loss, unavailable } = result;
  assert.deepEqual(pursuitCity.chase, { point: pursuitCity.origin, troops: 4000, status: 'garrison',
    siege: null, hexPath: [], movePath: ['xuchang'], retreated: false });
  assert.deepEqual(pursuitField.chase, { point: pursuitField.origin, troops: 4000, status: 'halt',
    siege: null, hexPath: [], movePath: [], retreated: false });
  for (const { flee, origin } of [pursuitCity, pursuitField]) {
    assert.notDeepEqual(flee.point, origin);
    assert.deepEqual([flee.status, flee.retreated, flee.hexPath, flee.movePath], ['halt', true, [], []]);
  }
  assert.equal(pursuitCity.flee.troops, 0);
  assert.ok(pursuitField.flee.troops > 0 && pursuitField.flee.troops < 1000);

  assert.deepEqual([disconnected.triggered, disconnected.queued, disconnected.correctTarget], [false, false, false]);
  assert.deepEqual(disconnected.after, disconnected.before);
  assert.deepEqual([connected.triggered, connected.queued, connected.correctTarget], [true, true, true]);
  assert.deepEqual(connected.after, connected.before);
  assert.deepEqual(firstWin, { won: true, count: 1 });
  assert.deepEqual(laterWin, { won: true, count: 4 });
  assert.deepEqual(loss, { won: false, count: null });
  for (const [pace, row] of [['normal', result.normalCamp], ['fast', result.fastCamp]]) {
    assert.deepEqual([row.initiated, row.mode, row.won, row.reports], [true, 'assault', true, 1], pace);
    assert.ok(row.troops[0] > row.troops[1]);
  }
  assert.deepEqual(result.normalCamp.positions, result.normalCamp.before);
  assert.deepEqual([result.normalCamp.animations, result.normalCamp.linked, result.fastCamp.animations],
    [1, true, 0]);

  for (const [march, state] of [[true, result.foreignRoute], [false, result.foreignIdle]]) {
    assert.deepEqual([state.won, state.foeRemoved], [true, true]);
    assert.deepEqual([state.settled.point, state.settled.status, state.settled.movePath, state.settled.hexPath],
      [state.city, march ? 'march' : 'halt', march ? ['chengdu'] : [], march ? [state.next] : []]);
  }
  for (const [attacks, state] of [[true, result.attacker], [false, result.defender]]) {
    assert.deepEqual([state.triggered, state.wasAttacker, state.fought, state.naval, state.won, state.loserRetreated],
      [true, attacks, 'battle', !attacks, true, true]);
    assert.deepEqual(state.troopTypes, ['heavy', 'heavy']);
    assert.ok(state.troops[0] < 6500 && state.troops[0] > state.troops[1] && state.troops[1] < 4300);
  }
  const activeWar = ['enemy', true, true];
  assert.deepEqual(result.directional, { report: 'battle', forward: activeWar, reverse: null, cooldown: [15, 15] });
  assert.deepEqual(result.bilateral, { report: 'battle', forward: activeWar, reverse: activeWar, cooldown: [15, 15] });

  for (const row of [result.xusheng, result.wenpin, result.outsideJing]) {
    assert.deepEqual([row.won, row.cleaned, row.owner, row.attackRetires], [false, true, 'shu', true]);
    assert.ok(row.guardTroops > 0 && row.garrison > 0 && row.garrison <= 600);
  }
  assert.equal(result.xusheng.initialized, true);
  assert.ok(result.xusheng.skills.includes('疑城'));
  assert.equal(result.wenpin.initialized, true);
  assert.ok(result.wenpin.skills.includes('镇荆'));
  assert.ok(!result.outsideJing.skills.includes('镇荆'));

  assert.deepEqual(unavailable, { aiCamp: false, aiMove: false, undefinedMap: false,
    before: unavailable.before, after: unavailable.before, modalOpened: false, unitsRetained: true, reports: 0 });
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
