'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');
const { saveSlot, reopenSlot } = require('../../visual_common');

const run = battleCase('r54-three-cities', async page => {
  const choice = '#siegeArrivalModal button';
  const before = await page.evaluate(() => {
    const { army, stage, at, roll } = battleFixture;
    const dests = ['shangyong', 'chengdu', 'shangyong', 'hanzhong'];
    const units = dests.map((id, i) => {
      const city = G.cities[id];
      Object.assign(city, { fac: 'shu', garrison: 25000, gentry: 90 });
      city.counties.forEach(c => { c.loyalty = 90; });
      const { q, r } = CITY_MAP[id];
      const ring = hexNeighbors(q, r).filter(p => !isWaterHex(...at(p)) &&
        !HEX_CITY[hkey(...at(p))] && getHexMoveCost(...at(p), 'heavy') < 999);
      return army('wei', ['张辽','曹仁','夏侯惇','于禁'][i], 2300, {
        pos: ring[i === 2 ? 1 : 0], status: 'march',
        hexPath: [{ col: q, row: r }], movePath: [id], _apSpentThisTurn: false,
      });
    });
    stage(...units);
    G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
    runAI = async () => {};
    _fastForward = false;
    roll(0.99);
    renderAll();
    return { turn: G.turn, ids: units.map(u => u.id) };
  });
  const state = () => page.evaluate(() => ({
    choices: document.querySelectorAll('#siegeArrivalModal button').length,
    city: _pendingSiegeArrival?.cityId ?? null,
    attackers: document.getElementById('siegeArrivalModal')?._ctx.attackers.map(u => u.id) ?? [],
    turn: G.turn, reports: _battleReports.length,
    units: G.units.filter(u => u.fac === 'wei').map(u => [u.id,u.siegeTarget,u._siegeTurnCount]),
  }));
  const [a,b,c,d] = before.ids;
  const check = async (city, attackers) => {
    assert.deepEqual(await state(), { choices: city ? 2 : 0, city, attackers,
      turn: before.turn + 1, reports: 0,
      units: [[a,'shangyong',1],[b,'chengdu',1],[c,'shangyong',1],[d,'hanzhong',1]] });
  };
  await page.locator('#btnTurn').click();
  await page.locator(choice).first().waitFor({ timeout: 12000 });
  await check('shangyong', [a,c]);
  await page.locator(choice).nth(1).click();
  await check('chengdu', [b]);
  await saveSlot(page, 2);
  page = await reopenSlot(page, 2);
  await page.locator(choice).first().waitFor({ timeout: 12000 });
  await check('chengdu', [b]);
  await page.locator(choice).nth(1).click();
  await check('hanzhong', [d]);
  await page.locator(choice).nth(1).click();
  await check(null, []);
});
module.exports = { run };
if (require.main === module) run().catch(e => { console.error(e); process.exitCode = 1; });
