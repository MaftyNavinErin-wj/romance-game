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
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
