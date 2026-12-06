'use strict';

const { spawnSync } = require('node:child_process');
const path = require('node:path');

const suites = {
  troops: [['troops.cjs']],
  economy: [
    ...['first', 'long-first', 'long-renewal', 'cancel', 'stale-once', 'stale-long'].map(name => ['economy_freight.cjs', name]),
    ...['taxes', 'tribute', 'dispatched-transfer', 'arrival-owner', 'city-unit-food', 'opening-turn'].map(name => ['economy_balances.cjs', name]),
  ],
  ownership: [['ownership.js']],
  decisions: [['decisions.cjs']],
  sequence: ['190', '214'].flatMap(scenario =>
    ['rules-A', 'rules-B'].map(seed => ['sequence.cjs', scenario, seed, '4'])),
};

if (require.main === module) {
  const names = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(suites);
  if (names.some(name => !Object.hasOwn(suites, name))) {
    console.error('Usage: node tests/rules/run.cjs [' + Object.keys(suites).join('|') + ']');
    process.exit(2);
  }
  const failed = [];
  for (const name of names) {
    for (const [script, ...args] of suites[name]) {
      const label = [script, ...args].join(' ');
      console.log('\n> ' + label);
      const run = spawnSync(process.execPath, [path.join(__dirname, script), ...args], { stdio: 'inherit' });
      if (run.error) console.error(run.error);
      if (run.status !== 0) failed.push(label);
    }
  }
  if (failed.length) {
    console.error('\nFailed commands:\n' + failed.join('\n'));
    process.exitCode = 1;
  }
}

module.exports = { suites };
