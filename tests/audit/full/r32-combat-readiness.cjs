'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r32-combat-readiness', async page => {
  const state = await page.evaluate(() => {
    const { tile, army, stage } = window.battleFixture;
    const classChoice = firstOfficer => {
      const unit = army('shu', firstOfficer, 1200, { squads: [firstOfficer, '诸葛亮'].map(genName =>
        ({ genName, troops: 1200, maxTroops: 1200, type: 'light', morale: 80 })) });
      return unit.squads[1]._classChoice;
    };

    const forest = tile('forest', ({ col, row }) => hexNeighbors(col, row).some(p =>
      !HEX_CITY[hkey(p.col, p.row)] && getTerrainAt(p.col, p.row) === 'plain'));
    const start = hexNeighbors(forest.col, forest.row).find(p =>
      !HEX_CITY[hkey(p.col, p.row)] && getTerrainAt(p.col, p.row) === 'plain');
    const ambush = [true, false].map(reachedTarget => {
      const unit = army('shu', '张任', 2000, {
        pos: start, type: 'light', status: 'march',
        hexPath: [forest], movePath: [], _aiAmbushTarget: reachedTarget ? forest : start,
      });
      stage(unit);
      processUnitMovement();
      return { status: unit.status, targetCleared: !Object.hasOwn(unit, '_aiAmbushTarget'),
        actual: [unit.hq, unit.hr], expected: [forest.col, forest.row],
        logged: G.logs.some(row => /抵达伏击点（林地）/.test(row.text ?? row.msg ?? '')) };
    });

    const city = G.cities.chengdu;
    const cityPos = { col: CITY_MAP.chengdu.q, row: CITY_MAP.chengdu.r };
    const nearCity = hexNeighbors(cityPos.col, cityPos.row).find(pos => !isWaterHex(pos.col, pos.row));
    const arrival = ['shu', 'none'].map(owner => {
      city.fac = owner;
      const unit = army('shu', '马谡', 2400, { pos: nearCity, type: 'light', status: 'march',
        hexPath: [cityPos], movePath: [] });
      stage(unit);
      processUnitMovement();
      return { status: unit.status, arrived: unit._arrivedThisTurn ?? false, movePath: unit.movePath };
    });
    city.fac = 'shu';

    const camp = army('shu', '马谡', 2400, { pos: start, status: 'camp', campMobilizeTurns: 2 });
    stage(camp);
    processMobilizing();
    const intermediate = [camp.status, camp.campMobilizeTurns];
    processMobilizing();

    return { classes: [classChoice('刘备'), classChoice('马谡')], ambush, arrival,
      camp: [intermediate, [camp.status, camp.campMobilizeTurns]] };
  });

  assert.deepEqual(state.classes, ['strategist', 'commander']);
  assert.deepEqual(state.ambush.map(result => result.status), ['ambush', 'halt']);
  assert.ok(state.ambush.every(result => result.targetCleared));
  for (const result of state.ambush) assert.deepEqual(result.actual, result.expected);
  assert.deepEqual(state.ambush.map(result => result.logged), [true, false]);
  assert.deepEqual(state.arrival, [
    { status: 'garrison', arrived: true, movePath: ['chengdu'] },
    { status: 'halt', arrived: false, movePath: ['chengdu'] },
  ]);
  assert.deepEqual(state.camp, [['camp', 1], ['halt', 0]]);
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
