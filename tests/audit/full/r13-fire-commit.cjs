'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r13-fire-commit');
  try {
    await setup(page, 'field');
    const results = await page.evaluate(async () => {
      const { player, enemy, positions } = window.battleAudit;
      const originalRandom = Math.random;
      const originalFastForward = _fastForward;
      const resources = G.factions.wei.res;
      const cost = getFireCost('wei');
      const snapshot = () => ({
        balance: [resources.gold, resources.wood],
        reports: _battleReports.length,
        defender: { troops: getUnitTroops(enemy), morale: enemy.squads[0].morale,
          status: enemy.status, debuffed: Object.hasOwn(enemy.squads[0], '_fireDebuff') },
        attackerStatus: player.status,
        checkbox: !!document.getElementById('bcFireCheck'),
        modalHidden: document.getElementById('battleConfirmModal').style.display === 'none',
        confirm: !!_currentBattleConfirm,
      });
      function prepare(mode) {
        _battleReports.length = 0;
        _fastForward = false;
        _currentBattleConfirm = null;
        G.units = [player, enemy];
        [player, enemy].forEach((unit, index) => {
          Object.assign(unit, { hq: positions[index].col, hr: positions[index].row,
            status: 'halt', _retreatedThisTurn: false, hexPath: [], _apRemaining: 3 });
          Object.assign(unit.squads[0], { troops: 3500, maxTroops: 3500, morale: 80 });
        });
        enemy.squads[0].type = 'rattan';
        const event = { playerSide: [player], enemySide: [enemy], nodeLabel: mode, playerIsAttacker: true };
        if (mode === 'abort') {
          player.status = 'ambush';
          Object.assign(event, { ambushBattle: true, ambushTerrain: 'forest' });
        } else {
          enemy.status = 'camp';
          Object.assign(event, { campBattle: true, campRole: 'attacker' });
        }
        _pendingBattleConfirms.push(event);
        Math.random = () => 0.99;
        _showNextBattleConfirm();
        const checkbox = document.getElementById('bcFireCheck');
        if (!checkbox) throw Error('Forest encounter did not show fire option');
        if (checkbox.checked) throw Error('A previous fire selection carried over');
        checkbox.click();
        _fastForward = true;
        return [checkbox.checked, checkbox.disabled];
      }

      try {
        G.seasonIdx = SEASONS.indexOf('夏');
        Object.assign(resources, cost);
        const abortCheck = prepare('abort');
        confirmAmbushAbort();
        const abort = snapshot();

        const failCheck = prepare('failed-fire');
        Math.random = () => 0.99;
        await confirmCampBattle('raid');
        const failed = { ...snapshot(), result: _battleReports.at(-1).fireResult,
          raid: _battleReports.at(-1).raidSuccess };
        await confirmCampBattle('raid');
        const repeated = snapshot();

        const depletedCheck = prepare('cannot-pay');
        await confirmCampBattle('raid');
        const depleted = { ...snapshot(), result: _battleReports.at(-1).fireResult };

        Object.assign(resources, cost);
        const successCheck = prepare('burned-but-raid-failed');
        let draws = 0;
        Math.random = () => draws++ === 0 ? 0 : 0.99;
        await Promise.all([confirmCampBattle('raid'), confirmCampBattle('raid')]);
        const success = { ...snapshot(), result: _battleReports.at(-1).fireResult,
          raid: _battleReports.at(-1).raidSuccess };
        return { cost, abortCheck, abort, failCheck, failed, repeated, depletedCheck, depleted,
          successCheck, success };
      } finally {
        Math.random = originalRandom;
        _fastForward = originalFastForward;
      }
    });
    assert.deepEqual(results.abortCheck, [true, false]);
    assert.deepEqual(results.abort.balance, [results.cost.gold, results.cost.wood]);
    assert.equal(results.abort.reports, 0);
    assert.equal(results.abort.attackerStatus, 'halt');
    assert.equal(results.abort.modalHidden, true);
    assert.equal(results.abort.confirm, false);

    assert.deepEqual(results.failCheck, [true, false]);
    assert.deepEqual(results.failed.balance, [0, 0]);
    assert.equal(results.failed.reports, 1);
    assert.equal(results.failed.raid, false);
    assert.equal(results.failed.result.success, false);
    assert.ok(results.failed.result.rate >= 20 && results.failed.result.rate <= 60);
    assert.deepEqual(results.failed.defender, { troops: 3500, morale: 80, status: 'camp', debuffed: false });
    const { result, raid, ...failedAfter } = results.failed;
    assert.deepEqual(results.repeated, failedAfter);

    assert.deepEqual(results.depletedCheck, [false, true]);
    assert.deepEqual(results.depleted.balance, [0, 0]);
    assert.equal(results.depleted.result, null);
    assert.deepEqual(results.depleted.defender, results.failed.defender);

    assert.deepEqual(results.successCheck, [true, false]);
    assert.deepEqual(results.success.balance, [0, 0]);
    assert.equal(results.success.reports, 1);
    assert.equal(results.success.raid, false);
    assert.deepEqual(results.success.result, { success: true, rate: result.rate, combined: '1.95',
      moralePct: 29, cpPct: 20 });
    assert.deepEqual(results.success.defender, { troops: 3500, morale: 47, status: 'camp', debuffed: false });
    assert.equal(results.success.checkbox, false);
    assert.equal(results.success.confirm, false);
    console.log('PASS checked fire abort, failed purchase, no funds and concurrent raid confirmation');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });

