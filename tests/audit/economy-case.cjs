'use strict';

const assert = require('node:assert/strict');
const { boot } = require('../rules/economy_harness.cjs');

async function runEconomyCase(check, faction = 'shu', scenario = '214') {
  const { window, state, errors } = await boot(faction, scenario);
  try {
    await check(window, state);
    assert.deepEqual(errors, []);
  } finally {
    window.close();
  }
}

function tip(window, show, ...args) {
  const event = new window.MouseEvent('click', { clientX: 120, clientY: 240, bubbles: true });
  window[show](event, ...args);
  const panel = window.document.getElementById('bdTip');
  assert.notEqual(panel.style.display, 'none');
  return [...panel.querySelectorAll('.bd-row')].map(row => ({
    label: row.firstElementChild?.textContent,
    value: row.children[1]?.textContent,
    text: row.textContent,
  }));
}

function row(rows, label) {
  const match = rows.find(entry => entry.label?.includes(label));
  assert.ok(match, 'Tooltip row: ' + label);
  return match.value ?? match.text;
}

function near(actual, expected, label) {
  assert.ok(Math.abs(actual - expected) < 1e-8, `${label}: expected ${expected}, got ${actual}`);
}

function setTech(window, id, researched) {
  window.eval('G').factions[id]._tech.researched = new Set(researched);
  window.eval('_techEffectCache = {};');
}

function fail(error) {
  console.error(error);
  process.exitCode = 1;
}

module.exports = { runEconomyCase, tip, row, near, setTech, fail };
