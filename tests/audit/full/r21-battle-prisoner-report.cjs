'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r21-battle-prisoner-report', async page => {
  const started = await page.evaluate(() => {
    const { field, army, stage, roll } = window.battleFixture;
    const pos = hexNeighbors(field.col, field.row)[0];
    // The defenders are too weak to survive, but they may be taken prisoner.
    const loser = army('shu', '马谡', 100, { pos, _retreatedThisTurn: true });
    const victor = army('wei', '张辽', 16000);
    stage(victor, loser);
    G._pendingPrisoners = [];
    roll(0.2);
    _resolveBattleEngagement([victor], [loser], '俘获查验');
    const report = _battleReports[0];
    const hidden = !showNextPrisonerModal();
    showNextBattleReport();
    return { hidden, report: [report.atkWins, report.annihilated, report.defLost, report.captureReports],
      pending: G._pendingPrisoners.slice() };
  });
  assert.equal(started.hidden, true);
  assert.deepEqual(started.report, [true, true, 100, [{ name: '马谡', action: 'pending' }]]);
  assert.deepEqual(started.pending, [{ name: '马谡', capturerFid: 'wei' }]);
  const report = page.locator('#battleModal');
  assert.match(await report.locator('#brBody').innerText(), /马谡 被俘，待处置/);
  await report.locator('button[onclick="closeBattleModal()"]').click();
  const prisoner = page.locator('#prisonerModal');
  await prisoner.waitFor();
  assert.match(await prisoner.innerText(), /马谡/);
  const release = prisoner.locator('button[onclick^="playerDisposePrisoner(\'release\'"]');
  const old = await release.elementHandle();
  await release.click();
  await old.evaluate(button => button.click());
  assert.deepEqual(await page.evaluate(() => ({
    pending: G._pendingPrisoners, active: _currentBattleReport,
    reports: _battleReports.length, prisonerVisible: document.getElementById('prisonerModal')?.style.display === 'flex',
  })), { pending: [], active: null, reports: 0, prisonerVisible: false });
  const city = await page.evaluate(() => {
    const { army, stage, roll } = window.battleFixture;
    const target = G.cities.shangyong;
    target.fac = 'shu';
    target.garrison = 50;
    const { q, r } = CITY_MAP[target.id];
    const pos = { col: q, row: r };
    const neighbor = hexNeighbors(q, r).find(p => !isWaterHex(p.col, p.row));
    const besieger = army('wei', '张辽', 75000, { pos: neighbor, status: 'siege',
      siegeTarget: target.id, _siegeTurnCount: 3 });
    const defender = army('shu', '马谡', 100, { pos, status: 'garrison' });
    const wounded = army('shu', '王平', 100, { pos, status: 'garrison' });
    G.genWounded = { ...G.genWounded, 王平: G.turn + WOUNDED_CD };
    stage(besieger, defender, wounded);
    G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
    _pendingSiegeArrival = { unitId: besieger.id, cityId: target.id };
    // Fixed draw for ordinary combat capture and a second wound for Wang Ping.
    roll(0.02);
    const breakoutChance = calcBreakoutChance;
    calcBreakoutChance = unit => {
      const chance = breakoutChance(unit);
      if (unit === defender) roll(0.99, 0.01);
      return chance;
    };
    _checkSiegeArrival();
    return target.id;
  });
  const arrival = page.locator('#siegeArrivalModal');
  await arrival.locator('button[onclick^="_siegeArrivalChoice(\'attack\'"]').click();
  await report.waitFor();
  const rows = await report.locator('.br-result-row').allTextContents();
  assert.equal(rows.filter(row => /马谡 被俘，待处置/.test(row)).length, 1);
  assert.equal(rows.filter(row => /王平 阵亡（永久）/.test(row)).length, 1);
  const siege = await page.evaluate(city => ({
    owner: G.cities[city].fac, pending: G._pendingPrisoners,
    death: _currentBattleReport.deathReports, capture: _currentBattleReport.siegeCaptureReports,
    buried: G.deadGenerals.has('王平'), breakout: _currentBattleReport.breakoutReports,
  }), city);
  assert.deepEqual(siege, {
    owner: 'wei', pending: [{ name: '马谡', capturerFid: 'wei' }],
    death: ['王平'], capture: [{ name: '马谡', action: 'pending' }], buried: true,
    breakout: [{ name: '马谡', success: false, lossRate: 100 }],
  });
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
