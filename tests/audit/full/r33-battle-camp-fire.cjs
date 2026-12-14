'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r33-battle-camp-fire', async page => {
  const result = await page.evaluate(() => {
    const { army, tile, stage, roll } = window.battleFixture;
    const forest = tile('forest', ({ col, row }) => hexNeighbors(col, row).some(pos =>
      !HEX_CITY[hkey(pos.col, pos.row)] && !isWaterHex(pos.col, pos.row)));
    const adjacent = hexNeighbors(forest.col, forest.row).find(pos =>
      !HEX_CITY[hkey(pos.col, pos.row)] && !isWaterHex(pos.col, pos.row));
    const cost = getFireCost('wu');
    const resources = G.factions.wu.res;
    const trial = ({ short = false, fire = true, hit = true, mode = 'raid', succeeds = false }) => {
      const attacker = army('wu', '周瑜', 4000, { pos: forest });
      const defender = army('shu', '赵云', 4000, { pos: adjacent, status: 'camp' });
      stage(attacker, defender);
      resources.gold = cost.gold;
      resources.wood = cost.wood - Number(short);
      const random = [...(fire && !short ? [hit ? 0 : 0.99] : []), ...(mode === 'raid' ? [succeeds ? 0 : 0.99] : []), 0.99, 0.5];
      roll(...random);
      const report = resolveCampBattle([attacker], [defender], mode, 'camp', fire);
      return { raid: report.raidSuccess ?? null, fire: report.fireResult?.success ?? null,
        spent: [cost.gold - resources.gold, cost.wood - Number(short) - resources.wood],
        defenderMorale: defender.squads[0].morale,
        clean: !Object.hasOwn(defender.squads[0], '_fireDebuff') && !Object.hasOwn(defender.squads[0], '_defBonus'),
        participants: report._atkUnitIds[0] === attacker.id && report._defUnitIds[0] === defender.id };
    };
    return { cost, trials: [trial({ fire: false }), trial({ short: true }), trial({ hit: false }),
      trial({}), trial({ succeeds: true }), trial({ mode: 'assault' })] };
  });

  assert.deepEqual(result.trials.map(({ raid, fire }) => [raid, fire]), [
    [false, null], [false, null], [false, false], [false, true], [true, true], [null, true],
  ]);
  const spent = [result.cost.gold, result.cost.wood];
  assert.deepEqual(result.trials.map(row => row.spent), [[0, 0], [0, 0], spent, spent, spent, spent]);
  assert.ok(result.trials[3].defenderMorale < result.trials[2].defenderMorale);
  assert.ok(result.trials.every(row => row.clean && row.participants));
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
