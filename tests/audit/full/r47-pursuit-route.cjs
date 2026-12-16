'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r47-pursuit-route', async page => {
  const flags = process.argv.slice(2);
  assert.ok(flags.every(flag => ['--march', '--siege'].includes(flag)), `Unknown arguments ${flags.join(' ')}`);
  const groups = { march: !flags.length || flags.includes('--march'), siege: !flags.length || flags.includes('--siege') };
  const results = await page.evaluate(async groups => {
    const { at, army, field, stage, roll } = battleFixture;
    const key = p => hkey(...at(p));
    const distance = (a, b) => hexDist(...at(a), ...at(b));
    const pos = u => ({ col: u.hq, row: u.hr });
    const neighbors = p => hexNeighbors(...at(p)).filter(p => HEX_TERRAIN[key(p)] && !HEX_CITY[key(p)]);
    const read = u => ({ pos: pos(u), status: u.status, path: u.hexPath.slice(), move: u.movePath.slice(),
      ap: u._apRemaining, troops: getUnitTroops(u), siege: u.siegeTarget ?? null, siegeTurns: u._siegeTurnCount ?? 0 });
    const terrain = (p, type) => {
      HEX_TERRAIN[key(p)] = type;
      delete HEX_ROAD[key(p)];
    };
    const xuchang = { col: CITY_MAP.xuchang.q, row: CITY_MAP.xuchang.r };
    const city = G.cities.xuchang;
    const cityRing = neighbors(xuchang);
    const cityStart = cityRing[0];
    const cityExit = cityRing.find(p => distance(p, cityStart) === 2);
    const cityFlank = neighbors(cityStart).find(p => distance(p, xuchang) === 2);
    const cityInsideFlank = cityRing.find(p => distance(p, cityStart) === 1);

    runAI = async () => {};
    processReinforcement = () => {};
    G._eventCooldown = Object.fromEntries(EVENT_DEFS.map(event => [event.id, 50]));

    function order(unit, target, cityId) {
      _fastForward = false;
      return issueUnitMove(unit, ...at(target), cityId);
    }

    async function tick() {
      _fastForward = true;
      const turn = G.turn;
      await nextTurn();
      if (G.turn !== turn + 1) throw new Error(`Turn stalled at ${turn}`);
    }

    function fight(winner, loser, playerAttacks) {
      _fastForward = true;
      _aiBattleProcessedThisTurn.clear();
      roll(0.99);
      const triggered = playerAttacks ? aiInitiateBattle(winner, loser) : aiInitiateBattle(loser, winner);
      const conf = _pendingBattleConfirms.shift();
      if (!triggered || !conf || conf.siegeBattle || conf.campBattle) throw new Error('Expected field contact');
      autoResolvePendingBattle(conf);
      const report = _battleReports.at(-1);
      return { playerAttacks, type: report?.type, won: report?.atkWins === playerAttacks,
        pursued: report?.pursued, enemyAlive: G.units.includes(loser), retreats: loser._retreatedThisTurn === true };
    }

    async function march(adjacent) {
      const routeHead = neighbors(field)[0];
      const target = neighbors(field).find(p => distance(p, routeHead) === (adjacent ? 1 : 2));
      [field, routeHead, target].forEach(p => terrain(p, 'plain'));
      const escape = neighbors(target).find(p => distance(p, field) === 2 && distance(p, routeHead) > 0);
      terrain(escape, 'plain');
      const unit = army('wei', '张辽', 4500, { _apRemaining: 0.25 });
      const foe = army('shu', '魏延', 3200, { pos: target, _apRemaining: 0, _aiRole: 'attack' });
      stage(unit, foe);
      const accepted = order(unit, routeHead);
      const queued = read(unit);
      const report = fight(unit, foe, false);
      const chased = read(unit);
      const retreat = pos(foe);
      const fullAP = calcUnitAP(unit);
      let previous = chased.pos;
      const legs = chased.path.map(point => {
        const leg = { point, distance: distance(previous, point),
          cost: getHexMoveCost(...at(point), getMainTroopType(unit), isWaterHex(...at(previous))) };
        previous = point;
        return leg;
      });
      await tick();
      return { accepted, routeHead, target, queued, report, chased, retreat, fullAP, legs, settled: read(unit),
        gap: distance(chased.pos, routeHead) };
    }

    async function garrison() {
      city.fac = 'wei';
      cityRing.forEach(p => terrain(p, 'impassable'));
      terrain(cityStart, 'plain');
      terrain(cityExit, 'plain');
      terrain(xuchang, 'hill');
      const unit = army('wei', '张辽', 4500, { pos: cityStart, _apRemaining: 0.25 });
      const foe = army('shu', '魏延', 3200, { pos: cityStart, _apRemaining: 0 });
      stage(unit);
      const accepted = order(unit, cityExit);
      const queued = read(unit);
      await tick();
      const arrived = read(unit);
      G.units.push(foe);
      const report = fight(unit, foe, true);
      const chased = read(unit);
      await tick();
      const settled = read(unit);
      unit._apRemaining = 0.25;
      const issuedAgain = order(unit, cityExit);
      const redirected = read(unit);
      return { accepted, xuchang, cityStart, cityExit, queued, arrived, report, chased, settled, issuedAgain, redirected };
    }

    async function siege(near) {
      city.fac = 'shu';
      city.siegeDecay = 0;
      terrain(xuchang, 'plain');
      const target = near ? cityInsideFlank : cityFlank;
      [cityStart, target].forEach(p => terrain(p, 'plain'));
      const escape = neighbors(target).find(p => distance(p, cityStart) === 2);
      terrain(escape, 'plain');
      const unit = army('wei', '张辽', 4500, { pos: cityStart, _apRemaining: 0.25 });
      const foe = army('shu', '魏延', 3200, { pos: target, _apRemaining: 0, _aiRole: 'attack' });
      stage(unit);
      const accepted = order(unit, xuchang, city.id);
      const queued = read(unit);
      await tick();
      const arrived = read(unit);
      const beforeDecay = city.siegeDecay;
      G.units.push(foe);
      const report = fight(unit, foe, false);
      const chased = read(unit);
      await tick();
      return { accepted, xuchang, cityStart, target, queued, arrived, report, chased, beforeDecay,
        afterDecay: city.siegeDecay, settled: read(unit), gap: distance(chased.pos, xuchang) };
    }

    return {
      ...(groups.march ? { adjacent: await march(true), skipped: await march(false), garrison: await garrison() } : {}),
      ...(groups.siege ? { nearSiege: await siege(true), remoteSiege: await siege(false) } : {}),
    };
  }, groups);

  console.log(JSON.stringify(results));
  for (const [name, state] of Object.entries(results)) {
    assert.equal(state.accepted, true);
    assert.equal(state.queued.status, 'march');
    assert.equal(state.queued.ap, 0.25);
    assert.deepEqual(state.report, { playerAttacks: state === results.garrison, type: 'battle',
      won: true, pursued: true, enemyAlive: true, retreats: true }, name);
  }
  if (groups.march) {
    const { adjacent, skipped } = results;
    assert.deepEqual([adjacent.chased.pos, adjacent.chased.status, adjacent.chased.path],
      [adjacent.target, 'march', [adjacent.routeHead]]);
    assert.deepEqual([adjacent.gap, adjacent.settled.pos, adjacent.settled.ap, adjacent.settled.path, adjacent.settled.status],
      [1, adjacent.routeHead, adjacent.fullAP - 1, [], 'halt']);

    assert.deepEqual([skipped.chased.pos, skipped.gap, skipped.queued.path], [skipped.target, 2, [skipped.routeHead]]);
    const stopped = skipped.settled.pos.col === skipped.chased.pos.col && skipped.settled.pos.row === skipped.chased.pos.row;
    if (stopped) {
      assert.deepEqual([skipped.settled.status, skipped.settled.ap], ['halt', skipped.fullAP]);
    } else {
      assert.ok(skipped.legs.length >= 2, 'The old first step is two hexes from the pursuit landing');
      assert.ok(skipped.legs.every(leg => leg.distance === 1 && leg.cost < 999), 'Every new step must be traversable');
      assert.deepEqual(skipped.legs.at(-1).point, skipped.routeHead);
      const walked = skipped.legs.length - skipped.settled.path.length;
      assert.ok(walked > 0);
      assert.deepEqual(skipped.settled.pos, skipped.legs[walked - 1].point);
      assert.deepEqual(skipped.settled.path, skipped.legs.slice(walked).map(leg => leg.point));
      assert.equal(skipped.settled.ap, skipped.fullAP - skipped.legs.slice(0, walked).reduce((n, leg) => n + leg.cost, 0));
    }

    const guard = results.garrison;
    assert.deepEqual(guard.queued.path, [guard.xuchang, guard.cityExit]);
    assert.deepEqual([guard.arrived.pos, guard.arrived.status, guard.arrived.path], [guard.xuchang, 'garrison', [guard.cityExit]]);
    assert.deepEqual([guard.chased.pos, guard.chased.status], [guard.cityStart, 'halt']);
    assert.deepEqual([guard.settled.pos, guard.settled.status], [guard.cityStart, 'halt']);
    assert.equal(guard.issuedAgain, true);
    assert.deepEqual([guard.redirected.pos, guard.redirected.status, guard.redirected.path],
      [guard.cityStart, 'march', [guard.xuchang, guard.cityExit]]);
  }

  if (groups.siege) {
    const { nearSiege, remoteSiege } = results;
    for (const state of [nearSiege, remoteSiege]) {
      assert.deepEqual([state.arrived.pos, state.arrived.status, state.arrived.siege], [state.cityStart, 'siege', 'xuchang']);
      assert.deepEqual(state.chased.pos, state.target);
    }
    assert.deepEqual([nearSiege.gap, nearSiege.chased.status, nearSiege.chased.siege], [1, 'siege', 'xuchang']);
    assert.deepEqual([nearSiege.settled.pos, nearSiege.settled.siege, nearSiege.settled.siegeTurns],
      [nearSiege.target, 'xuchang', nearSiege.chased.siegeTurns + 1]);
    assert.ok(nearSiege.afterDecay > nearSiege.beforeDecay);

    assert.deepEqual([remoteSiege.gap, remoteSiege.chased.status, remoteSiege.chased.siege, remoteSiege.chased.siegeTurns],
      [2, 'halt', null, 0], 'Pursuit outside the city ring must end the siege');
    assert.deepEqual([remoteSiege.settled.pos, remoteSiege.settled.status, remoteSiege.settled.siege, remoteSiege.settled.siegeTurns],
      [remoteSiege.target, 'halt', null, 0]);
    assert.ok(remoteSiege.afterDecay <= remoteSiege.beforeDecay, 'A broken siege must accrue no further city-defense decay');
  }
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
