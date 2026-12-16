'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('./r20-battle-fixture.cjs');

const run = battleCase('r43-terrain-preview-repro', async page => {
  const seed = await page.evaluate(() => {
    const { army, stage, tile } = window.battleFixture;
    const plainNeighbor = p => hexNeighbors(p.col, p.row).find(({ col, row }) =>
      !HEX_CITY[hkey(col, row)] && HEX_TERRAIN[hkey(col, row)] === 'plain');
    const start = tile('forest', plainNeighbor);
    const end = plainNeighbor(start);
    const attacker = army('wei', '徐晃', 4500, { pos: start, type: 'cavalry' });
    const defender = army('shu', '严颜', 4500, { pos: end, type: 'heavy', _retreatedThisTurn: true });
    stage(attacker, defender);
    const getRatio = terrain => calcUnitATK(attacker, [defender], terrain) / calcUnitDEF(defender, terrain);
    const ratio = getRatio('plain');
    const squad = attacker.squads[0];
    squad.troops = squad.maxTroops = Math.round(squad.troops * 1.25 / ratio);

    const label = html => new DOMParser().parseFromString(html, 'text/html').body.textContent;
    const expectedLabel = terrain => label(getStrengthLabel(calcUnitATK(attacker, [defender], terrain),
      calcUnitDEF(defender, terrain)));
    const settle = resolveBattle;
    resolveBattle = (attackers, defenders, terrain, options) => {
      window.r43TerrainApplied = terrain;
      return settle(attackers, defenders, terrain, options);
    };
    Math.random = () => 0.5;
    updateFog('wei');
    const center = hexToPixel(start.col, start.row);
    _mapScale = 3;
    _mapTx = 480 - center.x * _mapScale;
    _mapTy = 370 - center.y * _mapScale;
    renderAll();
    return { ids: [attacker.id, defender.id], start, end, troops: squad.troops,
      plainRatio: getRatio('plain'), forestRatio: getRatio('forest'),
      plainLabel: expectedLabel('plain'), forestLabel: expectedLabel('forest') };
  });
  assert.notEqual(seed.plainLabel, seed.forestLabel);
  for (const id of seed.ids) await page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${id}',"]`).click();
  const preview = await page.locator('#bcOdds span').innerText();
  await page.locator('#bcBtnFight').click();
  await page.locator('#battleModal').waitFor({ timeout: 25000 });
  const report = await page.evaluate(() => {
    const { type, atkATK, atkDEF, defATK, defDEF } = _currentBattleReport;
    const label = new DOMParser().parseFromString(getStrengthLabel(atkATK, defDEF), 'text/html').body.textContent;
    return { type, atkATK, atkDEF, defATK, defDEF, ratio: atkATK / defDEF, label, terrain: window.r43TerrainApplied };
  });
  console.log(JSON.stringify({ ...seed, preview, report }));
  assert.deepEqual([report.type, report.terrain, report.label], ['battle', 'forest', seed.forestLabel]);
  assert.equal(preview, seed.forestLabel, 'Land encounter preview should use the terrain applied to battle');
});

if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
