'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r43-terrain-reinforcement', async page => {
  const observations = [];
  const cases = [[false, 'flag'], [true, 'flag'], [false, 'hex'], [true, 'hex']];
  for (const [supportFirst, entry] of cases) {
    const seed = await page.evaluate(supportFirst => {
      const { army, stage, tile } = window.battleFixture;
      function neighbor(pos, terrain, predicate = () => true) {
        return hexNeighbors(pos.col, pos.row).find(p => !HEX_CITY[hkey(p.col, p.row)] &&
          HEX_TERRAIN[hkey(p.col, p.row)] === terrain && predicate(p));
      }
      const forest = tile('forest', p => neighbor(p, 'plain', end => neighbor(end, 'hill')));
      const end = neighbor(forest, 'plain', p => neighbor(p, 'hill'));
      const hill = neighbor(end, 'hill');
      const attacker = army('wei', '徐晃', 6000, { pos: forest, type: 'cavalry' });
      const support = army('wei', '李典', 3000, { pos: hill });
      const defender = army('shu', '严颜', 4500, { pos: end, _retreatedThisTurn: true });
      const thirdFaction = army('wu', '凌统', 3500, { pos: neighbor(forest, 'plain', p => p.col !== end.col || p.row !== end.row) });
      G.diplo['wei-wu'].status = G.diplo['wu-wei'].status = 'enemy';
      stage(...(supportFirst ? [support, attacker] : [attacker, support]), thirdFaction, defender);
      Math.random = () => 0.5;
      if (!window.r43ReinforcementProbe) {
        const settle = resolveBattle;
        resolveBattle = (atk, def, terrain, options) => {
          window.r43ReinforcementProbe.terrain = terrain;
          return settle(atk, def, terrain, options);
        };
        _playBattleCollisionAnim = async () => {};
      }
      window.r43ReinforcementProbe = {};
      updateFog('wei');
      const center = hexToPixel(forest.col, forest.row);
      _mapScale = 3;
      _mapTx = 480 - center.x * _mapScale;
      _mapTy = 370 - center.y * _mapScale;
      renderAll();
      return { attacker: attacker.id, defender: defender.id, end, positions: { forest, hill, end } };
    }, supportFirst);

    const flag = id => page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${id}',"]`);
    await flag(seed.attacker).click();
    if (entry === 'hex') {
      const point = await page.evaluate(({ col, row }) => {
        const { x, y } = hexToPixel(col, row);
        const matrix = document.getElementById('mapRoot').getScreenCTM();
        for (const [dx, dy] of [[3, 2], [-3, 2], [0, 3], [3, -2], [-3, -2]]) {
          const p = new DOMPoint(x + dx, y + dy).matrixTransform(matrix);
          const target = document.elementFromPoint(p.x, p.y);
          if (target?.closest('#mapSvg') && !target.closest('.unit-g,.city-g')) return { x: p.x, y: p.y };
        }
        return null;
      }, seed.end);
      assert.ok(point, 'The target terrain needs a clickable point outside the army flags');
      await page.mouse.click(point.x, point.y);
    } else {
      await flag(seed.defender).click();
    }
    await page.locator('#battleConfirmModal').waitFor();
    const selected = await page.evaluate(() => [_currentBattleConfirm.playerSide, _currentBattleConfirm.enemySide]
      .map(side => side.map(unit => unit.squads[0].genName)));
    assert.deepEqual([...selected[0]].sort(), ['徐晃', '李典'].sort());
    assert.deepEqual(selected[1], ['严颜']);
    await page.locator('#bcBtnFight').click();
    const close = page.locator('#battleModal button[onclick="closeBattleModal()"]');
    await close.waitFor();
    const result = await page.evaluate(() => {
      const { atkNames, defNames, atkTroops, defTroops, atkATK, defDEF } = _currentBattleReport;
      return { terrain: window.r43ReinforcementProbe.terrain, atkNames, defNames, atkTroops, defTroops, atkATK, defDEF };
    });
    assert.deepEqual([result.defNames, result.atkTroops, result.defTroops], ['严颜部', 9000, 4500]);
    observations.push({ supportFirst, entry, ...seed.positions, selected, ...result });
    await close.click();
  }
  console.log(JSON.stringify(observations));
  // Same attacker, tile, target, army and dice. Only roster order or click surface varies.
  for(const row of observations){
    assert.equal(row.terrain,'forest');
    assert.deepEqual([row.atkATK,row.defDEF],[observations[0].atkATK,observations[0].defDEF]);
  }
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
