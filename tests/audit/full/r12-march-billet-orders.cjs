'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r12-march-billet-orders');
  try {
    await setup(page, 'field');
    const movement = await page.evaluate(() => {
      const originalFastForward = _fastForward;
      const isField = p => !HEX_CITY[hkey(p.col, p.row)] && getTerrainAt(p.col, p.row) === 'plain' &&
        getHexMoveCost(p.col, p.row, 'light') === 1;
      const field = Object.keys(HEX_TERRAIN).map(hparse).filter(isField);
      const triple = field.map(start => {
        const step = hexNeighbors(start.col, start.row).find(isField);
        const end = step && hexNeighbors(step.col, step.row).find(p =>
          isField(p) && hexDist(start.col, start.row, p.col, p.row) === 2);
        return [start, step, end];
      }).find(([, , end]) => end);
      const [start, step, end] = triple;
      function army(fac, name, type, point, status = 'halt') {
        return Object.assign(createUnit({ fac, spawnCityId: fac === 'wei' ? 'xuchang' : 'chengdu',
          squads: [{ genName: name, type, troops: 1000, maxTroops: 1000, morale: 80 }],
        }), { hq: point.col, hr: point.row, status, mobilizingTurns: 0, movePath: [], hexPath: [] });
      }
      function report(u) {
        return { hex: hkey(u.hq, u.hr), status: u.status, ap: u._apRemaining,
          path: u.hexPath.map(p => hkey(p.col, p.row)), node: getUnitNodeId(u) };
      }
      function trial(count, occupantFaction, spendAP = false) {
        const unit = army('wei', '满宠', 'light', start, 'march');
        const occupant = army(occupantFaction, occupantFaction === 'wei' ? '陈群' : '魏延', 'heavy', step);
        unit.hexPath = [step, end].slice(0, count);
        unit._apSpentThisTurn = spendAP;
        G.units = [unit, occupant];
        processUnitMovement();
        return report(unit);
      }
      try {
        _fastForward = true;
        const through = trial(2, 'wei');
        const finalOccupied = trial(1, 'wei');
        const hostile = trial(2, 'shu');
        const playerSpent = trial(2, 'wei', true);

        const unit = army('wei', '满宠', 'heavy', start);
        const city = G.cities.xuchang;
        const cityDef = CITY_MAP[city.id];
        const home = { col: cityDef.q, row: cityDef.r };
        const neighbor = hexNeighbors(home.col, home.row).find(p =>
          !HEX_CITY[hkey(p.col, p.row)] && !isWaterHex(p.col, p.row) &&
          getHexMoveCost(p.col, p.row, 'heavy') <= 2);
        const enemy = army('shu', '魏延', 'heavy', neighbor, 'siege');
        enemy.siegeTarget = city.id;
        Object.assign(unit, { hq: home.col, hr: home.row, status: 'garrison' });
        G.units = [unit, enemy];
        const blocked = issueUnitMove(unit, neighbor.col, neighbor.row, null, false);
        const blockedState = report(unit);

        G.units = [unit];
        startMoveFromPanel(unit.id);
        const selected = [G.selUnitId, G.activeTab];
        const queued = issueUnitMove(unit, neighbor.col, neighbor.row, null, false);
        const queuedState = report(unit);
        cancelUnitMove(unit.id);
        const cancelled = report(unit);

        const coast = field.map(p => [p, hexNeighbors(p.col, p.row).find(nb =>
          isWaterHex(nb.col, nb.row) && getHexMoveCost(nb.col, nb.row, 'cavalry') <= 6)])
          .find(([, wet]) => wet);
        const sailor = army('wei', '满宠', 'cavalry', coast[0], 'march');
        sailor.hexPath = [coast[1], coast[0]];
        G.units = [sailor];
        processUnitMovement();
        const embarked = report(sailor);
        processUnitMovement();
        const landed = report(sailor);

        const gradient = field.map(p => [p, hexNeighbors(p.col, p.row).find(nb =>
          !HEX_CITY[hkey(nb.col, nb.row)] && !isWaterHex(nb.col, nb.row) &&
          getHexMoveCost(nb.col, nb.row, 'heavy') === 3)]).find(([, uphill]) => uphill);
        const difficult = name => {
          const mover = army('wei', name, 'heavy', gradient[0], 'march');
          mover.hexPath = [gradient[1]];
          G.units = [mover];
          processUnitMovement();
          return report(mover);
        };
        const ordinary = difficult('满宠');
        const dengAi = difficult('邓艾');
        return { through, finalOccupied, hostile, playerSpent, blocked, blockedState, selected, queued,
          queuedState, cancelled, embarked, landed, ordinary, dengAi, uid: unit.id, city: city.id,
          hexes: triple.map(p => hkey(p.col, p.row)), coast: coast.map(p => hkey(p.col, p.row)),
          gradient: gradient.map(p => hkey(p.col, p.row)) };
      } finally {
        _fastForward = originalFastForward;
      }
    });
    const [start, step, end] = movement.hexes;
    assert.deepEqual(movement.through, { hex: end, status: 'halt', ap: 1, path: [], node: null });
    assert.deepEqual(movement.finalOccupied, { hex: start, status: 'halt', ap: 3, path: [], node: null });
    assert.deepEqual(movement.hostile, { hex: start, status: 'halt', ap: 3, path: [step, end], node: null });
    assert.deepEqual(movement.playerSpent, { hex: start, status: 'march', ap: 3, path: [step, end], node: null });
    assert.equal(movement.blocked, false);
    assert.equal(movement.blockedState.status, 'garrison');
    assert.equal(movement.blockedState.node, movement.city);
    assert.deepEqual(movement.blockedState.path, []);
    assert.deepEqual(movement.selected, [movement.uid, 'mil']);
    assert.equal(movement.queued, true);
    assert.equal(movement.queuedState.status, 'march');
    assert.ok(movement.queuedState.path.length > 0);
    assert.deepEqual(movement.cancelled, movement.blockedState);
    assert.deepEqual(movement.embarked, { hex: movement.coast[1], status: 'march', ap: 0,
      path: [movement.coast[0]], node: null });
    assert.deepEqual(movement.landed, { hex: movement.coast[0], status: 'halt', ap: 0, path: [], node: null });
    assert.deepEqual(movement.ordinary, { hex: movement.gradient[0], status: 'march', ap: 2,
      path: [movement.gradient[1]], node: null });
    assert.deepEqual(movement.dengAi, { hex: movement.gradient[1], status: 'halt', ap: 0, path: [], node: null });

    const ai = await page.evaluate(() => {
      const fid = 'shu';
      const title = '魏延';
      const city = G.cities.chengdu;
      const { q, r } = CITY_MAP[city.id];
      const approach = hexNeighbors(q, r).find(p =>
        !HEX_CITY[hkey(p.col, p.row)] && !isWaterHex(p.col, p.row) &&
        hexAstar(p.col, p.row, q, r, 'light', fid)?.path.length > 1);
      const unit = Object.assign(createUnit({ fac: fid, spawnCityId: 'chengdu',
        squads: [{ genName: title, type: 'light', troops: 1000, maxTroops: 1000, morale: 80 }],
      }), { hq: approach.col, hr: approach.row, status: 'halt', mobilizingTurns: 1 });
      G.units = [unit];
      const issue = (type, params = {}) =>
        executeClaudeActions(fid, [{ type, army_leader: title, ...params }]).executed;
      const snapshot = () => ({ status: unit.status, mobilizing: unit.mobilizingTurns,
        role: unit._aiRole ?? null, target: unit._aiTarget ?? null, ap: unit._apRemaining,
        path: unit.hexPath.map(p => hkey(p.col, p.row)) });
      unit._apRemaining = 0;
      const before = snapshot();
      const foreign = executeClaudeActions('wei', [{ type: 'move', army_leader: title,
        target_city: city.id }]).executed;
      const mobilizing = issue('attack', { target_city: city.id });
      const still = snapshot();
      processMobilizing();
      const ready = snapshot();
      const invalid = issue('move', { target_city: 'no-such-city' });
      const rejected = snapshot();
      const assigned = issue('attack', { target_city: city.id });
      const order = snapshot();

      // Stale orders against our own city are cancelled immediately, even with a route.
      const fac = G.factions[fid];
      fac._aiPlan = null;
      G.turn = 9;
      Object.assign(unit, { _aiHaltTurn: 1, status: 'halt' });
      aiExecuteOrders(fid);
      const stale = snapshot();
      // The ninth-turn timeout applies to a still hostile, distant target.
      const enemy = G.cities.xuchang;
      const issued = issue('attack', { target_city: enemy.id });
      Object.assign(unit, { _aiHaltTurn: 1, status: 'halt' });
      aiExecuteOrders(fid);
      const beforeTimeout = snapshot();
      G.turn = 10;
      aiExecuteOrders(fid);
      const timedOut = snapshot();
      return { foreign, mobilizing, before, still, ready, invalid, rejected, assigned, order,
        stale, issued, enemy: enemy.id, hostile: isHostile(fid, enemy.fac), beforeTimeout, timedOut, cooldowns: [unit._aiCooldownTarget, unit._aiCooldownUntil,
          fac._aiTargetCooldowns?.[enemy.id]], destination: city.id, targetHex: hkey(q, r) };
    });
    assert.equal(ai.foreign, 0);
    assert.equal(ai.mobilizing, 0);
    assert.deepEqual(ai.still, ai.before);
    assert.equal(ai.ready.ap, 3);
    assert.equal(ai.ready.mobilizing, 0);
    assert.equal(ai.invalid, 0);
    assert.deepEqual(ai.rejected, ai.ready);
    assert.equal(ai.assigned, 1);
    assert.equal(ai.order.role, 'attack');
    assert.equal(ai.order.target, ai.destination);
    assert.equal(ai.order.path.at(-1), ai.targetHex);
    assert.deepEqual([ai.stale.role, ai.stale.target, ai.stale.path], ['idle', null, []]);
    assert.equal(ai.issued, 1);
    assert.equal(ai.hostile, true);
    assert.equal(ai.beforeTimeout.target, ai.enemy);
    assert.equal(ai.timedOut.role, null);
    assert.equal(ai.timedOut.target, null);
    assert.deepEqual(ai.cooldowns, [ai.enemy, 25, 16]);

    const billet = await page.evaluate(() => {
      const city = G.cities.xuchang;
      const { q, r } = CITY_MAP[city.id];
      const location = Object.keys(HEX_TERRAIN).map(hparse).find(p =>
        hexDist(q, r, p.col, p.row) === 6 && !isWaterHex(p.col, p.row));
      const unit = Object.assign(createUnit({ fac: 'wei', spawnCityId: city.id, squads: [
        { genName: '满宠', type: 'heavy', troops: 900, maxTroops: 1150, morale: 67 },
        { genName: '陈群', type: 'archer', troops: 0, maxTroops: 400, morale: 20 },
      ] }), { hq: location.col, hr: location.row, status: 'halt', level: 5 });
      G.units = [unit];
      G.selUnitId = unit.id;
      city.billetPool = [];
      setRetainers('满宠', 250);
      const beforeRetainers = getRetainers('满宠');
      _confirmBillet(unit.id, 'chengdu');
      const rejected = [G.units.includes(unit), getRetainers('满宠'), city.billetPool.length];
      billetUnit(unit.id);
      const option = document.querySelector(`[onclick="_confirmBillet('${unit.id}','${city.id}')"]`);
      const label = option?.textContent;
      option?.click();
      return { rejected, beforeRetainers, label, remaining: G.units.includes(unit),
        selected: G.selUnitId, retainers: getRetainers('满宠'),
        pool: city.billetPool.map(({ id, ...row }) => row), turn: G.turn, retainerLevel: RETAINER_LEVEL };
    });
    assert.deepEqual(billet.rejected, [true, billet.beforeRetainers, 0]);
    assert.equal(billet.beforeRetainers, 250);
    assert.match(billet.label, /行程1旬/);
    assert.deepEqual([billet.remaining, billet.selected, billet.retainers], [false, null, 0]);
    assert.deepEqual(billet.pool, [
      { genName: '满宠', troops: 250, maxTroops: 250, type: 'heavy', level: billet.retainerLevel,
        unitLevel: 5, billetTurn: billet.turn, readyTurn: billet.turn + 1 },
      { troops: 650, maxTroops: 900, type: 'heavy', level: 5,
        billetTurn: billet.turn, readyTurn: billet.turn + 1 },
    ]);
    console.log('PASS movement terrain, crowding and AP, AI orders and cooldown, and billet ledger');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
