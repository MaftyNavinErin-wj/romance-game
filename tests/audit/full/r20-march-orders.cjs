'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r20-march-orders');
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const city = CITY_MAP.chengdu;
      const path = hexNeighbors(city.q, city.r).find(({ col, row }) =>
        !HEX_CITY[hkey(col, row)] && !isWaterHex(col, row) && getHexMoveCost(col, row, 'heavy') < 999);
      const army = createUnit({ fac: 'shu', spawnCityId: city.id, squads: [
        { genName: '赵云', type: 'heavy', troops: 1000, maxTroops: 1000, morale: 75 },
      ] });
      const besieger = createUnit({ fac: 'wei', spawnCityId: city.id, squads: [
        { genName: '曹仁', type: 'heavy', troops: 1000, maxTroops: 1000, morale: 75 },
      ] });
      Object.assign(besieger, { hq: path.col, hr: path.row, status: 'siege', siegeTarget: city.id });
      G.units = [army, besieger];
      const initial = { status: 'halt', mobilizingTurns: 0, _apRemaining: 3 };
      const cases = [
        ['animating', {}, true], ['mobilizing', { mobilizingTurns: 1 }],
        ['camp', { status: 'camp' }], ['ambush', { status: 'ambush' }],
        ['siege', { status: 'siege' }], ['besieged garrison', { status: 'garrison' }],
        ['same position', {}, false, { col: city.q, row: city.r }],
        ['zero AP', { _apRemaining: 0 }],
      ];
      const violations = cases.flatMap(([label, state, animating, dest = path]) => {
        Object.assign(army, initial, state);
        _marchAnimating = Boolean(animating);
        const before = JSON.stringify(army);
        const issued = issueUnitMove(army, dest.col, dest.row, null, false);
        return issued !== false || JSON.stringify(army) !== before ? [label] : [];
      });
      G.selUnitId = null;
      const unexpectedSelections = cases.slice(1, 4).flatMap(([label, state]) => {
        Object.assign(army, initial, state);
        startMoveFromPanel(army.id);
        return G.selUnitId ? [label] : [];
      });
      startMoveFromPanel('missing');
      const missingSelection = G.selUnitId;
      cancelUnitMove('missing');
      G.units = [army];
      Object.assign(army, initial, { _apRemaining: 0.1 });
      startMoveFromPanel(army.id);
      const chosen = G.selUnitId === army.id && G.activeTab === 'mil';
      const issued = issueUnitMove(army, path.col, path.row, null, false);
      const queued = [army.status, army._apRemaining, army.hexPath.length, getUnitNodeId(army)];
      cancelUnitMove(army.id);
      const cancelled = [army.status, army._apRemaining, army.hexPath.length, army.movePath, getUnitNodeId(army)];
      Object.assign(army, { hq: path.col, hr: path.row, status: 'march', hexPath: [path], movePath: [city.id] });
      cancelUnitMove(army.id);
      return { violations, unexpectedSelections, missingSelection, chosen, issued, queued, cancelled,
        fieldCancel: [army.status, army.hexPath.length, army.movePath] };
    });
    assert.deepEqual(result, {
      violations: [], unexpectedSelections: [], missingSelection: null, chosen: true, issued: true,
      queued: ['march', 0.1, 1, 'chengdu'],
      cancelled: ['garrison', 0.1, 0, ['chengdu'], 'chengdu'],
      fieldCancel: ['halt', 0, []],
    });
    console.log('PASS march-state guards and cancellation preserve position and action points');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });