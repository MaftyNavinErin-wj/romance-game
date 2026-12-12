'use strict';

const assert = require('node:assert/strict');
const { boot } = require('../../rules/economy_harness.cjs');

function click(window, selector) {
  const element = window.document.querySelector(selector);
  assert.ok(element, selector);
  element.click();
}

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

function startLongLine(window, state) {
  const { donor, destination } = prepare(window, state);
  const stock = donor.storage;
  const sent = Math.floor(window.getCityFoodCost(destination).total * 8);
  assert.ok(sent > 200, 'the line must qualify for renewal when the cooldown ends');
  const distance = window.cityDist(donor.id, destination.id);
  const loss = distance <= 1 ? 0.05 : distance <= 2 ? 0.12 : 0.20;
  const net = Math.floor(sent * (1 - loss));
  click(window, '#foodAlerts [onclick="confirmFALong(\'tianshui\')"]');
  assert.equal(donor.storage, stock - sent);
  assert.equal(donor.transferCD, 6);
  assert.equal(destination.storage, 0);
  assert.equal(state.supplyLines[destination.id].fromId, donor.id);
  assert.equal(state.transfers.length, 1);
  assert.equal(state.transfers[0].amount, net);
  return { donor, destination, net };
}

function cancelLine(window, state) {
  const { donor, destination, net } = startLongLine(window, state);
  const shipment = state.transfers[0];
  const stock = donor.storage;
  click(window, '#supplyLinePanel [onclick="cancelSupplyLine(\'tianshui\')"]');
  assert.equal(state.supplyLines[destination.id], undefined);
  assert.equal(state.transfers[0], shipment);
  assert.equal(donor.storage, stock);
  assert.equal(donor.transferCD, 6);
  assert.equal(window.document.querySelector('#supplyLinePanel [onclick="cancelSupplyLine(\'tianshui\')"]'), null);

  for (let tick = 1; tick <= 7; tick++) {
    window.processTransfers();
    window.checkResupply();
    assert.equal(donor.storage, stock);
    assert.equal(donor.transferCD, Math.max(0, 6 - tick));
    assert.equal(state.transfers.length, tick < shipment.totalTurns ? 1 : 0);
    assert.equal(destination.storage, tick < shipment.totalTurns ? 0 : net);
  }
  assert.ok(state.foodAlertCards.some(card => card.cityId === destination.id));
}

async function main() {
  const { window, state, errors } = await boot('wei', '214');
  try {
    cancelLine(window, state);
    assert.deepEqual(errors, []);
    console.log('PASS: cancelling a standing supply line preserves its paid shipment and stops renewals');
  } finally {
    window.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
