'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r12-siege-relief-arrival');
  try {
    await setup(page, 'field');
    const result = await page.evaluate(() => {
      const city = G.cities.xuchang;
      const { q, r } = CITY_MAP[city.id];
      const [entrance, otherSide] = hexNeighbors(q, r).filter(p =>
        !isWaterHex(p.col, p.row) && !HEX_CITY[hkey(p.col, p.row)] &&
        getHexMoveCost(p.col, p.row, 'cavalry') < 999);
      const originalFastForward = _fastForward;
      const originalPlayer = G.playerFac;
      const make = (fac, genName, p, status) => Object.assign(createUnit({
        fac, spawnCityId: city.id,
        squads: [{ genName, type: 'cavalry', troops: 2000, maxTroops: 2000, morale: 80 }],
      }), { status, hq: p.col, hr: p.row, movePath: [] });

      function trial(mode) {
        G.playerFac = mode === 'ai' ? 'shu' : 'wei';
        const aid = make('wei', '曹仁', entrance, 'halt');
        const siege = make('shu', '魏延', otherSide, 'siege');
        const resident = make('wei', '满宠', { col: q, row: r }, 'garrison');
        siege.siegeTarget = city.id;
        city.garrison = 2000;
        city.siegeDecay = 0.6;
        G.units = [aid, siege, resident];
        G.logs = [];
        const order = mode === 'ai'
          ? executeClaudeActions('wei', [{ type: 'move', army_leader: '曹仁', target_city: city.id }]).executed
          : Number(issueUnitMove(aid, q, r, mode === 'unlabelled' ? null : city.id, false));
        const label = [...aid.movePath];
        if (mode === 'not-arrived') aid.mobilizingTurns = 1;
        processUnitMovement();
        const arrival = [aid.status, getUnitNodeId(aid), !!aid._arrivedThisTurn, !!resident._arrivedThisTurn];
        processSiegeDecay();
        const resolved = city.siegeDecay;
        const messages = () => G.logs.filter(log => log.msg.includes('城防重振')).length;
        const reliefCount = messages();
        // The next turn clears transient markers before movement. A resident cannot grant relief again.
        G.units.forEach(unit => { delete unit._arrivedThisTurn; });
        processUnitMovement();
        processSiegeDecay();
        return { order, label, arrival, resolved, reliefCount, nextCount: messages(), nextDecay: city.siegeDecay };
      }
      try {
        _fastForward = true;
        return { ai: trial('ai'), player: trial('player'), unlabelled: trial('unlabelled'),
          outside: trial('not-arrived') };
      } finally {
        G.playerFac = originalPlayer;
        _fastForward = originalFastForward;
      }
    });
    for (const [kind, state] of Object.entries(result)) {
      assert.equal(state.order, 1, kind);
      assert.deepEqual(state.label, kind === 'unlabelled' ? [] : ['xuchang'], kind);
      if (kind === 'outside') {
        assert.deepEqual(state.arrival, ['march', null, false, false]);
        assert.ok(state.resolved > 0.6 && state.nextDecay > state.resolved);
        assert.equal(state.reliefCount, 0);
        assert.equal(state.nextCount, 0);
      } else {
        assert.deepEqual(state.arrival, ['garrison', 'xuchang', true, false], kind);
        assert.equal(state.resolved, 0, kind);
        assert.equal(state.reliefCount, 1, kind);
        assert.equal(state.nextCount, 1, kind);
        assert.ok(state.nextDecay > 0, kind);
      }
    }
    console.log('PASS ordered relief marks fresh arrivals and restores city defense once');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });

