'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r44-defend-location', async page => {
  const { cases, out, home } = await page.evaluate(() => {
    const { army, stage } = window.battleFixture;
    const city = 'xuchang';
    const { q: col, r: row } = CITY_MAP[city];
    const outside = hexNeighbors(col, row).find(p => !HEX_CITY[hkey(p.col,p.row)] &&
      !isWaterHex(p.col,p.row) && getHexMoveCost(p.col,p.row,'light') < 999);
    const choose = _aiChooseDefensePosture;
    const route = hexAstar;
    const cases = {};
    try {
      for (const inside of [true, false]) {
        for (const kind of ['normal', 'ready', 'noStock', 'noRoute', 'lost']) {
          const target = kind === 'lost' ? 'chengdu' : city;
          const u = army('wei', '于禁', 3500, { pos: inside ? {col,row} : outside,
            status: inside ? 'garrison' : 'halt', _aiRole: 'defend', _aiTarget: target });
          stage(u);
          // Force only otherwise timing-dependent fallbacks. Normal uses the real posture selector.
          _aiChooseDefensePosture = kind === 'ready' ? () => 'halt' :
            kind === 'noStock' ? () => 'camp' : kind === 'noRoute' ?
            () => ({type:'ambush', hex:{col:col+3,row}}) : choose;
          hexAstar = kind === 'noRoute' ? () => null : route;
          G.factions.wei.res.gold = G.factions.wei.res.wood = 0;
          aiExecuteOrders('wei');
          cases[kind + inside] = [u.hq,u.hr,u.status,getUnitNodeId(u),u._aiRole,u._aiTarget];
        }
      }
    } finally { _aiChooseDefensePosture = choose; hexAstar = route; }
    return { cases, out: [outside.col,outside.row], home: [col,row] };
  });
  for (const inside of [false, true]) {
    for (const kind of ['normal','ready','noStock','noRoute','lost']) {
      assert.deepEqual(cases[kind + inside], [
        ...(inside ? [...home,'garrison','xuchang'] : [...out,'halt',null]),
        ...(kind === 'lost' ? ['idle',null] : ['defend','xuchang'])
      ], kind + inside);
    }
  }
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
