'use strict';
const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r70-starvation-ledger', async page => {
  const result = await page.evaluate(async () => {
    const { stage, army, field } = battleFixture;
    const unit = army('wei', '张辽', 1000, {pos: field});
    const control = army('wei', '曹仁', 1000, {pos: hexNeighbors(field.col, field.row)[0]});
    const last = army('wei', '许褚', 1000, {pos: hexNeighbors(field.col, field.row)[1]});
    stage(unit, control, last);
    unit.squads[0].troops = 17;
    unit.squads.push({...unit.squads[0], genName:'夏侯惇', troops:500});
    last.squads[0].troops = 33;
    for (const u of G.units) u._noSupplyTurns = getUnitRationTurns(u);
    for (const c of Object.values(G.cities)) if (c.fac === 'wei') c.storage = 0;
    const before = G.units.map(getUnitTroops);
    const saved = _serializeG();
    const ration = () => {
      const starved = processUnitFood();
      const losses = G.units.map((u,i) => before[i] - getUnitTroops(u));
      const reported = G.units.map(u => {
        const prefix = u.squads[0].genName + '部 断粮第';
        const row = G.logs.find(e => e.msg.includes(prefix));
        return Number(row?.msg.match(/逃散(\d+)人/)?.[1]);
      });
      return {losses, reported, wiped: G.units.map(u => starved.has(u.id))};
    };
    const direct = ration();
    _deserializeG(saved);
    const restored = ration();
    return {direct, restored};
  });
  console.log(JSON.stringify(result));
  for (const row of [result.direct,result.restored]) {
    assert.deepEqual(row.losses,[117,100,33]);
    assert.deepEqual(row.wiped,[false,false,true]);
    assert.deepEqual(row.reported,row.losses);
  }
});
module.exports = { run };
if (require.main===module) run().catch(e=>{console.error(e);process.exitCode=1;});
