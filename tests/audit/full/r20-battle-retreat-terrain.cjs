'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r20-battle-retreat-terrain', async page => {
  const results = await page.evaluate(() => {
    const { at, field, army, stage, roll } = window.battleFixture;
    // Keep the production retreat search and distance calculation. Shape one
    // six-hex ring around a city-free tile to isolate each route policy.
    const neighbors = hexNeighbors(field.col, field.row);
    const [chase, fallback, alternate] = neighbors;
    const run = (origin, terrain, breakout = false, occupied = false) => {
      HEX_TERRAIN[hkey(field.col, field.row)] = origin;
      neighbors.forEach(({ col, row }) => { HEX_TERRAIN[hkey(col, row)] = 'impassable'; });
      HEX_TERRAIN[hkey(fallback.col, fallback.row)] = terrain;
      HEX_TERRAIN[hkey(alternate.col, alternate.row)] = terrain;
      const fleeing = army('wei', '张辽', 1000, { status: 'march', _apRemaining: 0,
        hexPath: [fallback], movePath: ['xuchang'], _breakoutRetreat: breakout });
      const chaser = army('shu', '魏延', 6000, { pos: chase });
      const blockers = occupied ? [fallback, alternate].map(pos => army('wei', '夏侯惇', 10, { pos })) : [];
      stage(fleeing, chaser, ...blockers);
      roll(0.5);
      doRetreat([fleeing], [chaser], 'partial');
      return { moved: [fleeing.hq, fleeing.hr], chaser: [chaser.hq, chaser.hr],
        troops: getUnitTroops(fleeing), morale: fleeing.squads[0].morale,
        flags: [fleeing.status, fleeing._retreatedThisTurn], paths: [fleeing.hexPath, fleeing.movePath] };
    };
    return {
      water: run('water', 'water'),
      shore: run('water', 'plain'),
      land: run('plain', 'plain'),
      emergency: run('plain', 'water'),
      breakoutLand: run('plain', 'plain', true, true),
      breakoutWater: run('plain', 'water', true, true),
      blocked: run('plain', 'plain', false, true),
      blockedWater: run('water', 'water', false, true),
      field: at(field), chase: at(chase),
      route: at(hexDist(fallback.col, fallback.row, chase.col, chase.row) >=
        hexDist(alternate.col, alternate.row, chase.col, chase.row) ? fallback : alternate),
    };
  });
  const { field, chase, route, ...cases } = results;
  for (const [kind, state] of Object.entries(cases)) {
    const blocked = kind.startsWith('blocked');
    assert.deepEqual(state.moved, blocked ? field : route, kind);
    assert.deepEqual(state.chaser, blocked ? chase : field, kind);
    assert.ok(state.troops > 750 && state.troops < 1000, kind);
    assert.equal(state.morale, 72, kind);
    assert.deepEqual(state.flags, ['halt', true], kind);
    assert.deepEqual(state.paths, [[], []], kind);
  }
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
