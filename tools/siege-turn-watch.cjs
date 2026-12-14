'use strict';

// node tools/siege-turn-watch.cjs
// Exercise a full manual turn with two cities and three arrivals, including a mid-queue reload.
const assert = require('node:assert/strict');
const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');
const { saveSlot, reopenSlot } = require('../tests/visual_common');

const replay = surrender => battleCase('siege-turn-' + (surrender ? 'surrender' : 'hold'), async page => {
  const initial = await page.evaluate(surrender => {
    const { army, stage, at, roll } = battleFixture;
    for (const id of ['shangyong', 'chengdu']) {
      const loyalty = surrender && id === 'shangyong' ? 1 : 90;
      const city = Object.assign(G.cities[id], { fac: 'shu', garrison: 25000, gentry: loyalty });
      city.counties.forEach(c => { c.loyalty = loyalty; });
    }
    const group = ['shangyong', 'chengdu', 'shangyong'].map((id, i) => {
      const { q, r } = CITY_MAP[id];
      const ring = hexNeighbors(q, r).filter(p => !isWaterHex(...at(p)) &&
        !HEX_CITY[hkey(...at(p))] && getHexMoveCost(...at(p), 'heavy') < 999);
      return army('wei', ['张辽', '曹仁', '夏侯惇'][i], 2100, {
        pos: ring[i === 2 ? 1 : 0], status: 'march', hexPath: [{ col: q, row: r }],
        movePath: [id], _apSpentThisTurn: false,
      });
    });
    stage(...group);
    // Keep AI orders from modifying the staged queues. County surrender still runs normally.
    runAI = async () => {};
    G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
    _fastForward = false;
    roll(0.99);
    renderAll();
    return G.turn;
  }, surrender);
  const read = () => page.evaluate(() => ({
    turn: G.turn,
    id: _pendingSiegeArrival?.cityId ?? null,
    choices: document.querySelectorAll('#siegeArrivalModal button').length,
    attackers: document.querySelector('#siegeArrivalModal')?._ctx?.attackers.length ?? 0,
    units: G.units.filter(u => u.fac === 'wei').map(u => [u.status, u._siegeTurnCount ?? null]),
    owners: [G.cities.shangyong.fac, G.cities.chengdu.fac],
  }));
  const wait = '#siegeArrivalModal button:nth-child(2)';
  await page.locator('#btnTurn').click();
  await page.locator(wait).waitFor({ timeout: 12000 });
  const siege = ['siege', 1];
  const first = surrender ? ['garrison', null] : siege;
  const state = {
    turn: initial + 1, units: [first, siege, first], owners: [surrender ? 'wei' : 'shu', 'shu'],
  };
  if (!surrender) {
    assert.deepEqual(await read(), { ...state, id: 'shangyong', choices: 2, attackers: 2 });
    await page.locator(wait).click();
  }
  const pending = { ...state, id: 'chengdu', choices: 2, attackers: 1 };
  assert.deepEqual(await read(), pending);
  await saveSlot(page, 2);
  page = await reopenSlot(page, 2);
  await page.locator(wait).waitFor({ timeout: 12000 });
  assert.deepEqual(await read(), pending);
  await page.locator(wait).click();
  assert.deepEqual(await read(), { ...state, id: null, choices: 0, attackers: 0 });
});

(async () => {
  for (const surrender of [false, true]) await replay(surrender)();
})().catch(e => { console.error(e); process.exitCode = 1; });
