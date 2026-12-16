'use strict';
const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r90-defense', async page => {
  const results = await page.evaluate(() => {
    const { army, stage, roll } = battleFixture;
    const fid = 'wei', cityId = 'xuzhou';
    const start = { col: 62, row: 24 };
    G.playerFac = 'wu';
    G.cities.xiaopei.fac = fid;
    G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
    roll(0.5);
    return ['retained', 'withdrawn', 'captured', 'transit', 'blocked'].map(mode => {
      G.cities[cityId].fac = fid;
      const territory = _buildTerritoryMap();
      const intruder = Object.keys(territory).map(hparse).find(p =>
        territory[hkey(p.col,p.row)].cityId === cityId &&
        !HEX_CITY[hkey(p.col,p.row)] && !isWaterHex(p.col,p.row) &&
        hexDist(p.col,p.row,start.col,start.row) > 2);
      if (!intruder) throw Error('missing territorial intruder');
      G.fog[fid] = { [hkey(intruder.col,intruder.row)]: FOG_VISIBLE };
      const candidate = army(fid, '\u590f\u4faf\u60c7', 3400, { pos: start, status: 'garrison' });
      const enemy = army('shu', '\u5f20\u98de', 3200, { pos: intruder });
      stage(candidate, enemy);
      aiDefendResponse(fid);
      aiExecuteOrders(fid);
      const state = () => ({
        pos:[candidate.hq,candidate.hr], status:candidate.status, role:candidate._aiRole,
        target:candidate._aiTarget, move:candidate.movePath.slice(),
        route:candidate.hexPath.map(({col,row}) => [col,row])
      });
      const issued = state();
      if (mode === 'transit') Object.assign(candidate, {status:'garrison', _transitCity:'xiaopei'});
      if (mode === 'blocked') candidate.status = 'halt';
      if (['captured','transit','blocked'].includes(mode)) G.cities[cityId].fac = 'shu';
      if (mode === 'withdrawn') stage(candidate);
      aiDefendResponse(fid);
      aiExecuteOrders(fid);
      const revised = state();
      processUnitMovement();
      const after = state();
      aiDefendResponse(fid);
      aiExecuteOrders(fid);
      processUnitMovement();
      return {mode, intruder, issued, revised, after, next:state(), siege:candidate.siegeTarget ?? null};
    });
  });
  console.log(JSON.stringify(results));
  const [retained, withdrawn, captured, transit, blocked] = results;
  for (const { issued } of results) {
    assert.equal(issued.status, 'march');
    assert.equal(issued.role, 'defend');
    assert.equal(issued.target, 'xuzhou');
    assert.deepEqual(issued.move, ['xuzhou']);
    assert.ok(issued.route.length > 1);
  }
  assert.equal(retained.revised.role, 'defend');
  assert.notDeepEqual(retained.after.pos, retained.issued.pos);
  assert.equal(withdrawn.revised.role, 'idle');
  assert.deepEqual(withdrawn.revised.route, []);
  assert.deepEqual(withdrawn.after.pos, withdrawn.issued.pos);
  assert.equal(captured.revised.role, 'idle');
  assert.equal(captured.revised.target, null);
  assert.equal(retained.next.status, 'garrison');
  for (const row of [captured, transit, blocked]) {
    assert.deepEqual(row.revised.route, []);
    assert.deepEqual(row.revised.move, []);
    assert.deepEqual(row.after.pos, row.issued.pos);
    assert.deepEqual(row.next.pos, row.issued.pos);
    assert.equal(row.siege, null);
  }
  assert.equal(transit.revised.status, 'garrison');
});
module.exports = { run };
