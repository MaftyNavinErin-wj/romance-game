'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r21-battle-diplomatic-engagement', async page => {
  const state = await page.evaluate(() => {
    const { field, army, stage, roll } = window.battleFixture;
    const enemyPos = hexNeighbors(field.col, field.row)[0];
    const directions = (a, b) => [G.diplo[a + '-' + b], G.diplo[b + '-' + a]];
    const set = (a, b, status, rel) => directions(a, b).forEach(link => Object.assign(link, { status, rel }));
    const pair = (atk, def) => [army(atk, '张辽', 4400), army(def, '魏延', 4400,
      { pos: enemyPos, _retreatedThisTurn: true })];
    const clash = (a, b) => {
      const [atk, def] = pair(a, b);
      stage(atk, def);
      roll(0.8);
      _resolveBattleEngagement([atk], [def], '交战查验');
      return _battleReports[0]?.type;
    };
    set('wei', 'shu', 'neutral', 50);
    Object.assign(G.diplo['wei-shu'], { _brokenAllyTurn: G.turn, _peaceTurn: G.turn });
    const initial = clash('wei', 'shu');
    const declared = directions('wei', 'shu').map(link => [link.status, link._warDeclaredTurn, link._betrayal]);
    const cds = [G._diploCD_wei_shu, G._diploCD_shu_wei];
    const relAfter = directions('wei', 'shu').map(link => link.rel);
    const rematches = [clash('wei', 'shu'), clash('wei', 'shu')];
    const relFinal = directions('wei', 'shu').map(link => link.rel);
    // Try the two directions of a third-faction suzerain joining a battle.
    const linked = [];
    for (const vassal of ['wei', 'shu']) {
      set('wei', 'shu', 'enemy', 40);
      set('wei', 'wu', 'neutral', 60);
      set('shu', 'wu', 'neutral', 60);
      Object.assign(G.diplo[vassal + '-wu'], { status: 'vassal', suzerain: 'wu' });
      const played = clash('wei', 'shu');
      linked.push({ played, war: directions(vassal === 'wei' ? 'shu' : 'wei', 'wu')
        .map(link => [link.status, link.rel]) });
    }
    return { initial, declared, cds, relAfter, rematches, relFinal, linked, turn: G.turn };
  });
  assert.equal(state.initial, 'battle');
  assert.deepEqual(state.declared, Array(2).fill(['enemy', state.turn, true]));
  assert.deepEqual(state.cds, [15, 15]);
  assert.deepEqual(state.rematches, ['battle', 'battle']);
  assert.deepEqual(state.relFinal, state.relAfter.map(rel => rel - 2));
  assert.deepEqual(state.linked, Array(2).fill({ played: 'battle', war: Array(2).fill(['enemy', 45]) }));
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
