'use strict';

const assert = require('node:assert/strict');
const { boot } = require('../../rules/economy_harness.cjs');

function prepare(window, state) {
  const donor = state.cities.changan;
  const destination = state.cities.tianshui;
  Object.assign(donor, { storage: 1000000, transferCD: 0 });
  Object.assign(destination, { storage: 0, transferCD: 0 });
  state.foodAlertCards = [{ cityId: destination.id, cityName: destination.name, turns: 0, donor }];
  state.resupplyOn = true;
  window.renderFoodAlerts();
  return { donor, destination };
}

function snapshot(state, donor) {
  return { stock: donor.storage, cooldown: donor.transferCD, shipments: state.transfers.length,
    line: state.supplyLines.tianshui?.fromId ?? null };
}

function clickDispatch(window, action) {
  const button = window.document.querySelector(`#foodAlerts [onclick="${action}('tianshui')"]`);
  assert.ok(button, action);
  button.click();
}

async function main() {
  const changes = [];
  for (const [action, flip] of [
    ['confirmFAOnce', 'destination'],
    ['confirmFALong', 'donor'],
    ['renew', 'both'],
  ]) {
    const { window, state, errors } = await boot('wei', '214');
    try {
      const { donor, destination } = prepare(window, state);
      if (action === 'renew') {
        clickDispatch(window, 'confirmFALong');
        while (donor.transferCD > 0) window.processTransfers();
        assert.equal(state.transfers.length, 0);
        destination.storage = 0;
      }
      // Set the ownership fields as they stand after an intervening capture.
      if (flip !== 'destination') donor.fac = 'shu';
      if (flip !== 'donor') destination.fac = 'shu';
      const before = snapshot(state, donor);
      if (action === 'renew') window.checkResupply();
      else clickDispatch(window, action);
      const after = snapshot(state, donor);
      console.log(JSON.stringify({ action, flip, before, after }));
      changes.push({ action, before, after });
      assert.deepEqual(errors, []);
    } finally {
      window.close();
    }
  }
  for (const { action, before, after } of changes) {
    assert.deepEqual(after, before, `${action} cannot ship after either end leaves player territory`);
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
