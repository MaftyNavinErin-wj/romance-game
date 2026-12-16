'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r21-battle-siege-arrival', async page => {
  const cases = [
    { attackers: 150, defenders: 16000, decay: 0, odds: /凶多吉少/, guard: /1.6万/ },
    { attackers: 24000, defenders: 1200, decay: 1, odds: /胜券在握/, guard: /1,200/ },
    { defenders: 6500, decay: 0.99, range: [0.55, 0.70], odds: /略占上风/, guard: /6,500/ },
    { defenders: 6500, decay: 0.50, range: [0.45, 0.55], odds: /势均力敌/, guard: /6,500/ },
    { defenders: 6500, decay: 0.85, range: [0.30, 0.45], odds: /形势不利/, guard: /6,500/ },
  ];
  for (const scenario of cases) {
    const before = await page.evaluate(({ attackers, defenders, decay, range }) => {
      const { army, stage, roll } = window.battleFixture;
      const city = G.cities.shangyong;
      const { q, r } = CITY_MAP[city.id];
      const pos = hexNeighbors(q, r).find(({ col, row }) => !isWaterHex(col, row));
      const siege = army('wei', '张辽', attackers ?? 100, { pos, status: 'siege',
        siegeTarget: city.id, _siegeTurnCount: 1 });
      const reserve = army('wei', '夏侯惇', 1000, { pos, status: 'march' });
      city.fac = 'shu';
      city.siegeDecay = decay;
      city.garrison = defenders;
      stage(siege, reserve);
      roll(0.5);
      if (range) {
        const sq = siege.squads[0];
        for (let n = 100; n <= 30000; n += 100) {
          sq.troops = sq.maxTroops = n;
          const odds = _aiEstimateSiegeWinRate([siege], city.id);
          if (odds >= range[0] && odds < range[1]) break;
        }
      }
      _pendingSiegeArrival = { unitId: siege.id, cityId: city.id };
      window.siegeArrivalAudit = { siege, city };
      const opened = _checkSiegeArrival();
      const same = _checkSiegeArrival();
      const context = document.getElementById('siegeArrivalModal')._ctx;
      return { opened, same, arrivals: document.querySelectorAll('#siegeArrivalModal').length,
        sizes: [context.attackers.length, context.defenders.length] };
    }, { attackers: scenario.attackers, defenders: scenario.defenders, decay: scenario.decay, range: scenario.range });
    assert.deepEqual(before, { opened: true, same: true, arrivals: 1, sizes: [1, 0] });
    const arrival = page.locator('#siegeArrivalModal');
    const visible = await arrival.innerText();
    assert.match(visible, scenario.odds);
    assert.match(visible, scenario.guard);
    assert.match(visible, scenario.decay === 1 ? /城防已瓦解/ : /围满城防约需/);
    await arrival.locator('button[onclick^="_siegeArrivalChoice(\'siege\'"]').click();
    assert.deepEqual(await page.evaluate(() => {
      const { siege, city } = window.siegeArrivalAudit;
      return [siege.status, siege.siegeTarget, siege._siegeTurnCount, city.fac, _pendingSiegeArrival,
        _battleReports.length, _checkSiegeArrival()];
    }), ['siege', 'shangyong', 1, 'shu', null, 0, false]);
  }
  const invalid = await page.evaluate(() => {
    const { siege, city } = window.siegeArrivalAudit;
    _pendingSiegeArrival = { unitId: siege.id, cityId: city.id };
    siege.status = 'halt';
    return [_checkSiegeArrival(), _pendingSiegeArrival];
  });
  assert.deepEqual(invalid, [false, null]);
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
