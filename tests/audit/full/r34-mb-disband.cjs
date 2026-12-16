'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r34-mb-disband', async page => {
  const result = await page.evaluate(() => {
    const { army, stage } = window.battleFixture;
    const first = army(G.playerFac, '刘备', 1000);
    const second = army(G.playerFac, '关羽', 1000);
    stage(first, second);
    G.selUnitId = second.id;
    setRetainers('刘备', 0);
    let prompt;
    window.confirm = text => { prompt = text; return true; };
    disbandUnit(first.id);
    return { prompt, units: G.units.map(unit => unit.id), selection: G.selUnitId, otherId: second.id };
  });
  assert.deepEqual(result, { prompt: '确认解散刘备部？', units: [result.otherId], selection: result.otherId, otherId: result.otherId });
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
