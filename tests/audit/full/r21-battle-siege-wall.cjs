'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r21-battle-siege-wall', async page => {
  const result = await page.evaluate(() => {
    const { army, stage, roll } = window.battleFixture;
    const city = G.cities.xiangyang;
    const { q, r } = CITY_MAP[city.id];
    const pos = { col: q, row: r };
    const approach = hexNeighbors(q, r).find(({ col, row }) => !isWaterHex(col, row));
    const attacker = army('wei', '乐进', 250, { pos: approach, status: 'siege', morale: 100,
      siegeTarget: city.id, _siegeTurnCount: 4 });
    const guards = army('wu', '文聘', 9500, { pos, status: 'garrison' });
    guards.squads.push({ ...guards.squads[0], genName: '徐盛', troops: 2000, maxTroops: 2000 });
    city.fac = 'wu';
    city.garrison = 1100;
    stage(attacker, guards);
    G.selUnitId = attacker.id;
    const base = resolveBattle;
    const seen = {};
    resolveBattle = (a, d, terrain, opts) => {
      Object.assign(seen, { terrain, morale: opts.siegeAttackMoraleBonus,
        atkDebuff: a[0].squads[0]._xiaoyi_atk,
        defMult: d[0].squads[0]._defBonus, garrisonMult: d[1].squads[0]._defBonus });
      return base(a, d, terrain, opts);
    };
    roll(0.999);
    const report = resolveSiegeBattle([attacker], [guards], city, city.name);
    const clean = [attacker, guards].every(unit =>
      unit.squads.every(sq => !Object.hasOwn(sq, '_defBonus') && !Object.hasOwn(sq, '_xiaoyi_atk')));
    return { report, seen, clean, owner: city.fac, garrison: city.garrison,
      remaining: [G.units.includes(attacker), G.selUnitId, getUnitTroops(attacker)] };
  });
  const { report, seen, clean } = result;
  assert.deepEqual([report.atkWins, report.annihilated, report.defTroops], [false, true, 12600]);
  assert.deepEqual(result.remaining, [false, null, 0]);
  assert.equal(result.owner, 'wu');
  assert.ok(result.garrison > 0 && result.garrison <= 1100);
  assert.deepEqual([seen.terrain, seen.morale], ['plain', 18]);
  assert.ok(Math.abs(seen.defMult - report.defMult * 1.20) < 1e-10);
  assert.equal(seen.defMult, seen.garrisonMult);
  assert.ok(Math.abs(seen.atkDebuff / 0.95 - 1) < 1e-10 ||
    Math.abs(seen.atkDebuff / 0.95 - 1.05) < 1e-10);
  assert.ok(['先登', '疑城', '镇荆'].every(name => report.skillLogs.some(log => log.name === name)));
  assert.equal(clean, true);
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
