'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r54-field-anchor', async page => {
  const results = await page.evaluate(() => {
    const { stage, army, field, at } = battleFixture;
    const direct = hexNeighbors(...at(field))[0];
    const wing = hexNeighbors(...at(direct)).find(p => hexDist(...at(p), ...at(field)) === 2 &&
      !isWaterHex(...at(p)) && !HEX_CITY[hkey(...at(p))]);
    const rows = [];
    _fastForward = true;
    for (const named of [false,true]) for (const moved of [false,true]) {
      const lead = army('wei', '张辽', 3400);
      const target = army('shu', '赵云', 3100, { pos: direct });
      const support = army('shu', '魏延', 1200, { pos: wing });
      // Array order is deliberately different from contact order.
      stage(lead, support, target);
      _checkInstantBattleTrigger(lead, named ? target.id : null);
      const conf = _pendingBattleConfirms.shift();
      if (!conf || conf.enemySide[0] !== support) throw Error('missing support-first setup');
      if (moved) [support.hq,support.hr] = [CITY_MAP.chengdu.q,CITY_MAP.chengdu.r];
      const ok = refreshBattleConfirm(conf);
      rows.push({ named, moved, ok, ids: conf.enemySide.map(u => u.id),
        expected: moved ? [target.id] : [support.id,target.id] });
    }
    return rows;
  });
  for (const r of results) {
    assert.equal(r.ok,true,JSON.stringify(r));
    assert.deepEqual(r.ids,r.expected);
  }
});
module.exports = { run };
if (require.main === module) run().catch(e => { console.error(e); process.exitCode = 1; });
