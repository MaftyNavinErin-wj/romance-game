'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r12-ai-siege-move');
  try {
    await start214ShuDirect(page);
    const state = await page.evaluate(() => {
      const { q, r } = CITY_MAP.shangyong;
      G.cities.shangyong.fac = 'shu';
      const approach = hexNeighbors(q, r).find(p => !isWaterHex(p.col, p.row) &&
        getHexMoveCost(p.col, p.row, 'cavalry') < 999 &&
        hexAstar(p.col, p.row, CITY_MAP.luoyang.q, CITY_MAP.luoyang.r, 'cavalry', 'wei')?.path.length > 1);
      const unit = Object.assign(createUnit({ fac: 'wei', spawnCityId: 'luoyang',
        squads: [{ genName: '曹操', type: 'cavalry', troops: 2000, maxTroops: 2000, morale: 80 }],
      }), { hq: approach.col, hr: approach.row, status: 'siege', siegeTarget: 'shangyong',
        _siegeTurnCount: 4, _aiRole: 'attack', _aiTarget: 'shangyong' });
      G.units = [unit];
      const before = structuredClone(unit);
      const order = type => ({ type, army_leader: '曹操', target_city: 'luoyang' });
      const blocked = executeClaudeActions('wei', [order('move'), order('attack')]);
      const whileBesieging = structuredClone(unit);
      const released = executeClaudeActions('wei', [order('cancel_siege'), order('move')]);
      return { before, whileBesieging, blocked: [blocked.executed, blocked.skipped],
        released: [released.executed, released.skipped], after: structuredClone(unit),
        dest: hkey(CITY_MAP.luoyang.q, CITY_MAP.luoyang.r) };
    });
    assert.deepEqual(state.blocked, [0, 2]);
    assert.deepEqual(state.whileBesieging, state.before);
    assert.deepEqual(state.released, [2, 0]);
    assert.equal(state.after.siegeTarget, null);
    assert.equal(state.after._siegeTurnCount, 0);
    assert.equal(state.after.status, 'march');
    assert.equal(state.after._aiTarget, 'luoyang');
    assert.equal(state.after._aiRole, 'move');
    const final = state.after.hexPath.at(-1);
    assert.equal(`${final.col},${final.row}`, state.dest);
    console.log('PASS AI siege must be cancelled before move or attack');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });

