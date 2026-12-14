'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r30-ui-battle-phantoms', async page => {
  for (const terrain of ['plain', 'water']) {
    const displayed = await page.evaluate(async terrain => {
      const { tile, army, stage } = window.battleFixture;
      const adjacent = ({ col, row }) => hexNeighbors(col, row).find(pos =>
        !HEX_CITY[hkey(pos.col, pos.row)] && getTerrainAt(pos.col, pos.row) === terrain);
      const start = tile(terrain, pos => Boolean(adjacent(pos)));
      const end = adjacent(start);
      const attacker = army('wei', '司马懿', 2468, { pos: start });
      const defender = army('shu', '魏延', 593, { pos: end });
      stage(attacker, defender);
      G.fog.wei[hkey(start.col, start.row)] = FOG_VISIBLE;
      renderMap();

      // The attacker has a pre-battle count. The older defender record has position only.
      const snapshots = {
        [attacker.id]: { hq: start.col, hr: start.row, troops: 12500 },
        [defender.id]: { hq: end.col, hr: end.row },
      };
      const water = terrain === 'water';
      const layer = water ? '.naval-anim-layer' : '.battle-anim-layer';
      const report = { type: 'battle', isNaval: water, atkWins: true };
      const animation = water ? _playNavalBattleAnim(report, [attacker], [defender], snapshots)
        : _playBattleCollisionAnim([attacker], [defender], report, snapshots);
      const phantoms = [...document.querySelectorAll(`${layer} .ba-inner`)].map(group => ({
        labels: [...group.querySelectorAll('text')].map(label => label.textContent),
        paths: group.querySelectorAll('path').length,
      }));
      await animation;
      return { phantoms, cleaned: !document.querySelector(layer), unlocked: !_battleAnimating };
    }, terrain);
    const paths = terrain === 'water' ? 2 : 0;
    assert.deepEqual(displayed, { phantoms: [
      { labels: ['司马', '1.3万'], paths }, { labels: ['魏延', '593'], paths },
    ], cleaned: true, unlocked: true });
  }

  const legacy = await page.evaluate(() => {
    const { animG, invS } = _baCore.ensureAnimLayer('r30-phantom-audit-layer');
    const unit = { fac: 'wei', squads: [
      { genName: '张辽', troops: 420 }, { genName: '曹仁' }, { genName: '夏侯惇', troops: 80 },
    ] };
    const start = { x: 90, y: 150 };
    const helper = getUnitTroops;
    const renderers = [_baCore.makePhantom, _baCore.makeShipPhantom];
    const labels = group => [...group.querySelectorAll('text')].map(label => label.textContent);
    // Emulate the animation renderer loading without the troop helper.
    getUnitTroops = undefined;
    try {
      return renderers.map(render => ({
        live: labels(render(animG, unit, start, invS)),
        zeroSnapshot: labels(render(animG, unit, start, invS, 0)),
        absentSquads: labels(render(animG, { fac: 'wei' }, start, invS)),
      }));
    } finally {
      getUnitTroops = helper;
      animG.remove();
    }
  });
  for (const result of legacy) {
    assert.deepEqual(result, { live: ['张辽', '500'], zeroSnapshot: ['张辽', '0'], absentSquads: ['?', '0'] });
  }
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
