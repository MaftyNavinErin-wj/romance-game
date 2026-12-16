'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r34-mb-orders', async page => {
  const result = await page.evaluate(() => {
    const { army, stage, at, field } = window.battleFixture;
    const unit = army(G.playerFac, '刘备', 1000, { pos: field, status: 'garrison', _apRemaining: 0 });
    stage(unit);
    const original = [...unit.movePath];
    const outOfBounds = issueUnitMove(unit, -1, -1);
    const exhausted = issueUnitMove(unit, ...at(hexNeighbors(...at(field))[0]));
    return { outOfBounds, exhausted, path: unit.movePath, original, status: unit.status };
  });
  assert.deepEqual(result, { outOfBounds: false, exhausted: false, path: result.original, original: result.original, status: 'garrison' });
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
