'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('./r20-battle-fixture.cjs');

const run = battleCase('r35-mil-march-friendly-overlap', async page => {
  const result = await page.evaluate(async () => {
    const { army, at, field, stage } = window.battleFixture;
    const corridor = [field];
    while (corridor.length < 4) {
      const next = hexNeighbors(...at(corridor.at(-1))).find(p =>
        !HEX_CITY[hkey(...at(p))] && hexDist(...at(field), ...at(p)) === corridor.length);
      if (!next) throw new Error('No terrain for four-hex corridor');
      corridor.push(next);
    }
    const [, first, second, destination] = corridor;
    for (const pos of corridor) {
      for (const neighbor of hexNeighbors(...at(pos))) HEX_TERRAIN[hkey(...at(neighbor))] = 'impassable';
    }
    const traverse = async (options = {}) => {
      const { crowded = true, instant = false, terrain = 'mountain', secondTerrain = 'plain',
        endpoint = destination, ownCity = false, foreignCity = false, enemy = false, apBonus = false,
        roads = false } = options;
      for (const pos of corridor) {
        HEX_TERRAIN[hkey(...at(pos))] = 'plain';
        delete HEX_ROAD[hkey(...at(pos))];
      }
      if (roads) {
        HEX_ROAD[hkey(...at(first))] = true;
        HEX_ROAD[hkey(...at(second))] = true;
      }
      const key = hkey(...at(destination));
      HEX_TERRAIN[key] = terrain;
      HEX_TERRAIN[hkey(...at(second))] = secondTerrain;
      if (ownCity || foreignCity) {
        HEX_CITY[key] = 'xuchang';
        G.cities.xuchang.fac = ownCity ? G.playerFac : 'shu';
      }
      const unit = army(G.playerFac, apBonus ? '曹休' : '张辽', 1400, { type: apBonus ? 'cavalry' : 'heavy' });
      const blocker1 = army(G.playerFac, '夏侯惇', 600, { pos: first });
      const blocker2 = army(G.playerFac, '曹仁', 600, { pos: second });
      const blocker3 = army(ownCity ? G.playerFac : 'shu', ownCity ? '李典' : '魏延', 600, { pos: destination });
      stage(unit, blocker1, ...(crowded ? [blocker2] : []), ...(enemy || ownCity ? [blocker3] : []));
      updateFog(G.playerFac);
      const fullAP = calcUnitAP(unit);
      unit._apRemaining = instant ? fullAP : 0.25; // Below even a road step, so queued cases never start an animation.
      const launched = issueUnitMove(unit, ...at(endpoint), ownCity || foreignCity ? 'xuchang' : null);
      if (instant) {
        while (_marchAnimating) await new Promise(resolve => setTimeout(resolve, 20));
      } else {
        // The normal turn reset clears this flag before the pending route resumes.
        unit._apSpentThisTurn = false;
        processUnitMovement();
      }
      if (ownCity || foreignCity) delete HEX_CITY[key];
      return { launched, fullAP, ap: unit._apRemaining, path: unit.hexPath.map(at), pos: [unit.hq, unit.hr],
        status: unit.status, troops: getUnitTroops(unit),
        occupants: G.units.filter(u => u.hq === unit.hq && u.hr === unit.hr).map(u => u.squads[0].genName) };
    };
    const cases = [];
    for (const instant of [false, true]) {
      cases.push({ single: await traverse({ instant, crowded: false }), crowded: await traverse({ instant }),
        exact: await traverse({ instant, terrain: 'plain', roads: true }), terminal: await traverse({ instant, endpoint: second }),
        water: await traverse({ instant, secondTerrain: 'water', apBonus: true }),
        enemy: await traverse({ instant, terrain: 'plain', enemy: true, apBonus: true }),
        foreign: await traverse({ instant, terrain: 'plain', foreignCity: true, apBonus: true }),
        own: await traverse({ instant, terrain: 'plain', ownCity: true, apBonus: true }) });
    }
    return { cases, route: corridor.slice(1).map(at), origin: at(field) };
  });
  const { route, origin } = result;
  for (const [index, cases] of result.cases.entries()) {
    const waiting = index === 0 ? 'halt' : 'march';
    assert.deepEqual(cases.crowded.pos, origin, JSON.stringify(cases.crowded));
    for (const state of Object.values(cases)) {
      assert.equal(state.launched, true);
      assert.equal(state.troops, 1400);
    }
    assert.deepEqual(cases.single, { launched: true, fullAP: 2, ap: 0, path: [route[2]], pos: route[1],
      status: 'march', troops: 1400, occupants: ['张辽'] });
    for (const [kind, status, path] of [
      ['crowded', waiting, route], ['terminal', 'halt', route.slice(0, 2)], ['water', waiting, route],
      ['enemy', 'halt', route], ['foreign', 'halt', route],
    ]) {
      const state = cases[kind];
      assert.deepEqual([state.pos, state.ap, state.status, state.path, state.occupants.length],
        [origin, state.fullAP, status, path, 1], kind);
    }
    assert.deepEqual([cases.exact.pos, cases.exact.ap, cases.exact.path, cases.exact.occupants],
      [route[2], 0, [], ['张辽']]);
    assert.deepEqual([cases.own.pos, cases.own.ap, cases.own.status, cases.own.path, cases.own.occupants],
      [route[2], cases.own.fullAP - 3, 'garrison', [], ['曹休', '李典']]);
  }
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
