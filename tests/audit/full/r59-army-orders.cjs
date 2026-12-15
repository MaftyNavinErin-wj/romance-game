'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r59-army-orders', async page => {
  const result = await page.evaluate(() => {
    const { army, stage, at, field, roll } = battleFixture;
    const cityPoint = id => ({ col: CITY_MAP[id].q, row: CITY_MAP[id].r });
    const pos = u => [u.hq, u.hr];
    const path = u => u.hexPath.map(at);
    const armyState = u => [u.status, pos(u), path(u), u.movePath, u._aiHaltTurn ?? null];
    const war = (a, b) => {
      G.diplo[a + '-' + b] = { status: 'enemy' };
      G.diplo[b + '-' + a] = { status: 'enemy' };
    };
    const own = 'chengdu', target = 'xuchang';
    G.cities[own].fac = 'shu';
    G.cities[target].fac = 'wei';
    war('shu', 'wei');
    _fastForward = true;

    const clear = (...units) => {
      stage(...units);
      _currentBattleConfirm = null;
      _pendingBattleConfirms.length = 0;
      _aiBattleProcessedThisTurn.clear();
    };
    const outcomeCount = () =>
      _battleReports.length + _pendingBattleConfirms.length + Number(!!_currentBattleConfirm);
    const points = hexNeighbors(...at(field)).flatMap(p => hexNeighbors(...at(p)));
    const enemyHex = points.find(p => hexDist(...at(field), ...at(p)) === 2 &&
      !HEX_CITY[hkey(...at(p))] && getTerrainAt(...at(p)) === 'plain');

    // A visible enemy two cells away prompts an interception instead of a city route.
    const interceptor = army('shu', '赵云', 10000, {
      _aiRole: 'attack', _aiTarget: target, _aiHaltTurn: G.turn, _aiBlockedCount: 2,
    });
    const enemy = army('wei', '张辽', 100, { pos: enemyHex });
    clear(interceptor, enemy);
    G.fog.shu = { [hkey(...at(enemyHex))]: FOG_VISIBLE };
    roll(0.5);
    aiExecuteOrders('shu');
    const intercept = {
      state: armyState(interceptor), enemy: at(enemyHex), outcomes: outcomeCount(),
      blocked: interceptor._aiBlockedCount ?? null,
    };
    processUnitMovement();
    const contact = {
      state: armyState(interceptor), distance: hexDist(...pos(interceptor), ...pos(enemy)),
      outcomes: outcomeCount(),
    };
    aiExecuteOrders('shu');
    contact.resolved = outcomeCount();

    // A visible enemy beyond contact range can occupy a now-impassable cell.
    const blockedLead = army('shu', '赵云', 10000, { _aiRole: 'attack', _aiTarget: target });
    const blockedEnemy = army('wei', '张辽', 100, { pos: enemyHex });
    clear(blockedLead, blockedEnemy);
    const blockedKey = hkey(...at(enemyHex));
    const previousTerrain = HEX_TERRAIN[blockedKey];
    HEX_TERRAIN[blockedKey] = 'impassable';
    G.fog.shu = { [blockedKey]: FOG_VISIBLE };
    aiExecuteOrders('shu');
    const blocked = {
      impassable: getHexMoveCost(...at(enemyHex), 'light', false) >= 999,
      contact: unitsContact(blockedLead, blockedEnemy), enemy: at(enemyHex),
      state: armyState(blockedLead), outcomes: outcomeCount(),
    };
    HEX_TERRAIN[blockedKey] = previousTerrain;

    const neighbor = hexNeighbors(...at(field)).find(p => !HEX_CITY[hkey(...at(p))]);
    const markedMarch = (targetHex, occupied = false) => {
      const lead = army('shu', '赵云', 1500, {
        status: 'march', hexPath: [neighbor], movePath: [],
        _aiAmbushTarget: { col: targetHex.col, row: targetHex.row },
      });
      const blocker = army('shu', '关羽', 100, { pos: neighbor });
      clear(lead, ...(occupied ? [blocker] : []));
      processUnitMovement();
      return [armyState(lead), lead._aiAmbushTarget ?? null, outcomeCount()];
    };
    const marks = [markedMarch(neighbor), markedMarch(neighbor, true)];

    // Unclaimed city hexes admit marching units but cannot become garrisons.
    const start = hexNeighbors(...at(cityPoint(own))).find(p =>
      !HEX_CITY[hkey(...at(p))] && !isWaterHex(...at(p)) &&
      getHexMoveCost(...at(cityPoint(own)), 'light', false) < 999);
    const arrival = fac => {
      G.cities[own].fac = fac;
      const lead = army('shu', '赵云', 1500, {
        pos: start, type: 'light', status: 'march', hexPath: [cityPoint(own)], movePath: [],
      });
      clear(lead);
      processUnitMovement();
      return [armyState(lead), !!lead._arrivedThisTurn, outcomeCount()];
    };
    const arrivals = [arrival('none'), arrival('shu')];

    // Genuine selection with the faction fog disabled and a unit still mustering.
    const frontier = [...aiFrontierEnemyCities('shu')].filter(id => CITY_MAP[id] && G.cities[id]);
    const ready = army('shu', '赵云', 2000);
    const mustering = army('shu', '关羽', 4000, { _aiRole: 'attack', _aiTarget: target });
    Object.assign(mustering.squads[0], { troops: 500, _musterTarget: 4000, _mustered: 500 });
    const select = (withFog, pending = mustering) => {
      clear(ready, ...(pending ? [pending] : []));
      G.factions.shu._aiPlan = null;
      if (withFog) G.fog.shu = {};
      else delete G.fog.shu;
      roll(0.5);
      aiSelectTargets('shu');
      return {
        troops: ready.squads[0].troops, roles: G.units.map(u => [u._aiRole, u._aiTarget]),
        assigned: G.factions.shu._aiPlan.targets.flatMap(t => t.assignedUnits),
      };
    };
    const selections = [select(true), select(false)];
    const roster = { ready: ready.id, mustering: mustering.id, capable: isAiMusterReady(mustering) };
    const oldOrder = army('shu', '赵云', 2000, { _aiRole: 'attack', _aiTarget: target });
    const neighbour = army('wei', '张辽', 1000, { pos: enemyHex });
    const reconsider = fog => {
      clear(oldOrder, neighbour);
      G.factions.shu._aiPlan = null;
      if (fog) G.fog.shu = {};
      else delete G.fog.shu;
      aiSelectTargets('shu');
      return [oldOrder._aiRole, oldOrder._aiTarget];
    };
    const fogOrders = [reconsider(false), reconsider(true)];

    const weakOrder = withSiege => {
      const lead = army('shu', 'Lead', 850, { _aiRole: 'attack', _aiTarget: target });
      const enemy = army('wei', 'Enemy', 1000, { pos: enemyHex });
      const siege = army('shu', 'Besieger', 100, {
        pos: cityPoint(target), status: 'siege', siegeTarget: target,
      });
      clear(lead, enemy, ...(withSiege ? [siege] : []));
      G.fog.shu = { [hkey(...at(enemyHex))]: FOG_VISIBLE };
      const trials = Array.from({ length: 80 }, (_, i) => i < 24 ? [0.99, 0.01] : [0.01, 0.99]).flat();
      roll(...trials, 0.5);
      const winRate = fuzzyEstimateWinRate([lead], [enemy], 'shu');
      roll(...trials, 0.5);
      aiExecuteOrders('shu');
      return { winRate, state: armyState(lead), outcomes: outcomeCount() };
    };
    const weakOrders = [weakOrder(false), weakOrder(true)];

    const stationed = army('shu', '赵云', 10000, { pos: cityPoint(own), status: 'garrison' });
    const remoteSiege = army('wei', '张辽', 10, { pos: cityPoint(target), status: 'siege', siegeTarget: own });
    clear(stationed, remoteSiege);
    aiDefenderDecision('shu');
    const remoteDefense = [stationed.status, stationed.squads[0].troops, remoteSiege.status, outcomeCount()];
    Object.assign(remoteSiege, { hq: start.col, hr: start.row });
    clear(stationed, remoteSiege);
    roll(0.5);
    aiDefenderDecision('shu');
    const nearbyDefense = outcomeCount();

    const targetPoint = cityPoint(target);
    const targetKey = hkey(...at(targetPoint));
    const oldTerrain = HEX_TERRAIN[targetKey];
    const approach = hexNeighbors(...at(targetPoint)).find(p =>
      !HEX_CITY[hkey(...at(p))] && getHexMoveCost(...at(p), 'light', false) < 999);
    const ambusher = army('shu', '赵云', 1500, { pos: targetPoint });
    const invader = army('wei', '张辽', 1000, { pos: approach });
    clear(ambusher, invader);
    HEX_TERRAIN[targetKey] = 'forest';
    const hostileForest = _aiFindAmbushHex(ambusher, invader, target, 'shu');
    G.cities[target].fac = 'shu';
    const ownForest = _aiFindAmbushHex(ambusher, invader, target, 'shu');
    G.cities[target].fac = 'wei';
    HEX_TERRAIN[targetKey] = oldTerrain;
    const cityAmbush = { hostileForest, ownForest, targetPoint };

    // Isolate one front. Even five weak armies cannot reach the siege threshold.
    for (const city of Object.values(G.cities)) city.fac = 'none';
    G.cities[own].fac = 'shu';
    const border = ROAD_ADJ[own].find(id => G.cities[id] && CITY_MAP[id]);
    G.cities[border].fac = 'wei';
    G.cities[border].garrison = 100000;
    _aiInvalidateThreatCache();
    delete G.fog.shu;
    G.factions.shu._aiPlan = null;
    const volunteers = Array.from({ length: 10 }, (_, i) => army('shu', 'Volunteer ' + i, 100));
    clear(...volunteers);
    roll(0.5);
    aiSelectTargets('shu');
    const cap = {
      target: border, assignments: G.factions.shu._aiPlan.targets.map(t => [t.cityId, t.assignedUnits.length]),
      roles: volunteers.map(u => [u._aiRole, u._aiTarget]),
    };

    // Without any home cities, neither a return route nor a food source exists.
    G.cities[own].fac = 'none';
    G.factions.shu._aiPlan = null;
    const straggler = army('shu', '赵云', 1500, { pos: cityPoint(border), movePath: [border] });
    clear(straggler);
    aiSelectTargets('shu');
    const underNoCity = getUnitFoodAllocation(straggler);
    processUnitFood();
    const lostHome = {
      state: armyState(straggler), role: straggler._aiRole, target: straggler._aiTarget,
      allocation: underNoCity, noSupplyTurns: straggler._noSupplyTurns,
      pos: at(cityPoint(border)),
    };

    return { intercept, contact, blocked, marks, arrivals, selections, roster,
      fogOrders, weakOrders, remoteDefense, nearbyDefense, cityAmbush, cap, lostHome,
      frontier, own, field: at(field), neighbor: at(neighbor), city: at(cityPoint(own)) };
  });

  const { intercept, contact, blocked, marks, arrivals, selections, roster } = result;
  assert.deepEqual([intercept.state[0], intercept.state[1], intercept.state[2].at(-1),
    intercept.state[4], intercept.blocked, intercept.outcomes],
    ['march', result.field, intercept.enemy, null, null, 0], JSON.stringify(intercept));
  assert.deepEqual([contact.state[0], contact.state[2], contact.distance, contact.outcomes],
    ['halt', [intercept.enemy], 1, 0], JSON.stringify(contact));
  assert.equal(contact.resolved, 1, JSON.stringify(contact));

  assert.deepEqual([blocked.impassable, blocked.contact, blocked.outcomes], [true, false, 0], JSON.stringify(blocked));
  assert.notDeepEqual(blocked.state[2].at(-1), blocked.enemy, JSON.stringify(blocked));

  assert.deepEqual(marks, [
    [['ambush', result.neighbor, [], [], null], null, 0],
    [['halt', result.field, [], [], null], null, 0],
  ]);
  assert.deepEqual(arrivals, [
    [['halt', result.city, [], [result.own], null], false, 0],
    [['garrison', result.city, [], [result.own], null], true, 0],
  ]);
  assert.equal(roster.capable, false);
  assert.deepEqual(selections[0], {
    troops: 2000, roles: [['idle', null], ['attack', 'xuchang']], assigned: [],
  });
  assert.equal(selections[1].roles[0][0], 'attack', JSON.stringify(result));
  assert.ok(result.frontier.includes(selections[1].roles[0][1]), JSON.stringify(result));
  assert.deepEqual(selections[1].assigned, [roster.ready]);
  assert.deepEqual(selections[1].roles[1], ['attack', 'xuchang']);

  assert.deepEqual(result.fogOrders, [['attack', 'xuchang'], ['idle', null]]);
  const [withoutSiege, withSiege] = result.weakOrders;
  assert.ok(withoutSiege.winRate >= 0.2 && withoutSiege.winRate < 0.4, JSON.stringify(result.weakOrders));
  assert.equal(withoutSiege.winRate, withSiege.winRate);
  assert.deepEqual([withoutSiege.state[0], withoutSiege.state[2], withoutSiege.outcomes], ['halt', [], 0]);
  assert.deepEqual([withSiege.state[0], withSiege.state[2].at(-1), withSiege.outcomes],
    ['march', intercept.enemy, 0]);
  assert.deepEqual(result.remoteDefense, ['garrison', 10000, 'siege', 0]);
  assert.equal(result.nearbyDefense, 1);
  assert.equal(result.cityAmbush.hostileForest, null);
  assert.deepEqual(result.cityAmbush.ownForest, { ...result.cityAmbush.targetPoint, terrain: 'forest' });

  const { cap, lostHome } = result;
  assert.deepEqual(cap.assignments, [[cap.target, 5]]);
  assert.equal(cap.roles.filter(([role, target]) => role === 'attack' && target === cap.target).length, 5);
  assert.equal(cap.roles.filter(([role, target]) => role === 'idle' && target === null).length, 5);
  assert.deepEqual([lostHome.state[0], lostHome.state[1], lostHome.state[2], lostHome.role, lostHome.target],
    ['halt', lostHome.pos, [], 'idle', null]);
  assert.deepEqual(lostHome.allocation, { city: null, amount: 0, supplied: false });
  assert.equal(lostHome.noSupplyTurns, 1);
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
