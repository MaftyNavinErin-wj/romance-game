'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../visual_common');

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r34-ma-stale-truce-repro', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = 'wei';
      const city = Object.values(G.cities).find(c => c.fac === 'shu' && CITY_MAP[c.id] &&
        !isWaterHex(CITY_MAP[c.id].q, CITY_MAP[c.id].r));
      const unit = structuredClone(G.units.find(u => u.fac === fid));
      const { q, r } = CITY_MAP[city.id];
      const approach = hexNeighbors(q, r).find(({ col, row }) => !HEX_CITY[hkey(col, row)] &&
        !isWaterHex(col, row) && getHexMoveCost(col, row, 'light', false) < 999);
      const third = structuredClone(G.units.find(u => u.fac === 'wu'));
      const nearby = hexNeighbors(approach.col, approach.row).find(({col,row}) =>
        !HEX_CITY[hkey(col,row)] && !isWaterHex(col,row) && getHexMoveCost(col,row,'light',false)<999);
      Object.assign(third, { hq: nearby.col, hr: nearby.row, status: 'halt' });
      G.fog[fid] ??= {};
      G.fog[fid][hkey(third.hq, third.hr)] = FOG_VISIBLE;
      G.diplo['wei-wu'] = { status: 'enemy', rel: 0 };
      G.diplo['wu-wei'] = { status: 'enemy', rel: 0 };
      city.garrison = 0;
      Object.assign(unit, {
        hq: approach.col, hr: approach.row, status: 'halt', _aiTarget: city.id, _aiRole: 'attack',
        mobilizingTurns: 0, hexPath: [{ col: q, row: r }], movePath: [city.id],
      });
      G.units = [unit, third];
      G.factions[fid]._aiPlan = {
        targets: [{ cityId: city.id, assignedUnits: [unit.id] }],
        lastReviewTurn: G.turn,
      };
      G.diplo['wei-shu'] = { status: 'truce', rel: 0 };
      G.diplo['shu-wei'] = { status: 'truce', rel: 0 };
      const hostile = isHostile(fid, city.fac);
      aiSelectTargets(fid);
      const afterPlanning = [unit._aiRole, unit._aiTarget === city.id, unit.hexPath.length];
      aiExecuteOrders(fid);
      const afterOrders = [unit.status, !!unit.siegeTarget, unit._aiRole, unit._aiTarget, unit.hexPath.length, unit.movePath.length];
      aiDoSiege(fid);
      const afterSiege = [unit.status, !!unit.siegeTarget];
      G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
      G.units = [unit];
      Object.assign(unit, { _aiTarget: city.id, _aiRole: 'attack', hexPath: [{col:q,row:r}], movePath: [city.id] });
      aiExecuteOrders(fid);
      const atWar = [unit.status, unit.siegeTarget === city.id];
      return { hostile, afterPlanning, afterOrders, afterSiege, atWar };
    });
    assert.deepEqual(result, { hostile: false, afterPlanning: ['attack', true, 1],
      afterOrders: ['halt', false, 'idle', null, 0, 0], afterSiege: ['halt', false], atWar: ['siege', true] });
    consoleCollector.assertClean();
    console.log('PASS stale offensive path cleared on truce', JSON.stringify(result));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
