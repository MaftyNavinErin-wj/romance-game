'use strict';

// node tests/stress-chrome.cjs both 0 100 300 4
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');
const { pick, captureState } = require('./smoke');
const { inspect, requireNonnegative, saveProjection, compareSave, checkSave, RESOURCE_KEYS } = require('./stress');
const { findChromeExecutable } = require('./visual_common');

const seedSource = fs.readFileSync(require.resolve('./vendor/seedrandom.js'), 'utf8');
const entry = pathToFileURL(path.resolve(__dirname, '..', 'project_romance_v181.html')).href;
const checks = [requireNonnegative, inspect, pick, captureState, saveProjection, compareSave, checkSave];

async function play(browser, scenario, index, limit) {
  const seed = 'project_romance_stress_' + index;
  const context = await browser.newContext();
  const errors = [];
  const start = Date.now();
  try {
    await context.route(/^https?:/, route => route.abort());
    await context.addInitScript({ content: [
      '(() => { const module = { exports: {} };', seedSource,
      'window.__SMOKE_TEST__ = true;',
      'window.__SMOKE_SEED__ = ' + JSON.stringify(seed) + ';',
      'Math.random = module.exports(window.__SMOKE_SEED__);',
      'const RESOURCE_KEYS = ' + JSON.stringify(RESOURCE_KEYS) + ';',
      ...checks.map(fn => fn.toString()),
      'window.__stress = { inspect, checkSave }; })();',
    ].join('\n') });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(entry, { waitUntil: 'load' });
    const result = await page.evaluate(async ({ scenario, limit }) => {
      if (scenario === '190') G.playerFac = 'caocao';
      initGame(scenario);
      _fastForward = true;
      let completed = 0;
      try {
        window.__stress.inspect(window, G);
        for (; completed < limit; completed++) {
          const oldTurn = G.turn;
          await nextTurn();
          if (G.turn !== oldTurn + 1) throw new Error('Turn did not advance once');
          window.__stress.inspect(window, G);
        }
        window.__stress.checkSave(window, G);
        return { completed };
      } catch (error) {
        return { completed, turn: G.turn, error: error.message, logs: G.logs.slice(0, 5) };
      }
    }, { scenario, limit });
    if (errors.length && !result.error) result.error = errors.join('\n');
    return { scenario, index, seed, ms: Date.now() - start, ...result };
  } finally {
    await context.close();
  }
}

async function main() {
  const [scenario = 'both', firstArg = '0', countArg = '100', turnsArg = '300', jobsArg = '2', ...extra] = process.argv.slice(2);
  const [first, count, limit, jobs] = [firstArg, countArg, turnsArg, jobsArg].map(Number);
  const scenarios = scenario === 'both' ? ['190', '214'] : [scenario];
  if (extra.length || !scenarios.every(s => ['190', '214'].includes(s)) ||
    ![first, count, limit, jobs].every(Number.isSafeInteger) || first < 0 || count < 1 ||
    first + count > 10000 || limit < 1 || limit > 2000 || jobs < 1) {
    throw new Error('Usage: node tests/stress-chrome.cjs [190|214|both] [first] [count] [turns] [jobs]');
  }
  const tasks = Array.from({ length: count }, (_, i) => scenarios.map(id => [id, first + i])).flat();
  const browser = await chromium.launch({ executablePath: findChromeExecutable(), headless: true });
  let next = 0;
  const totals = { passed: 0, failed: 0, completed: 0 };
  try {
    await Promise.all(Array.from({ length: Math.min(jobs, tasks.length) }, async () => {
      while (next < tasks.length) {
        const [id, index] = tasks[next++];
        let result;
        try {
          result = await play(browser, id, index, limit);
        } catch (error) {
          result = { scenario: id, index, completed: 0, error: error.message };
        }
        if (result.error) result.replay = ['node tests/stress-chrome.cjs', id, index, 1, limit, 1].join(' ');
        console.log(JSON.stringify(result));
        totals.completed += result.completed;
        if (result.error) totals.failed++;
        else totals.passed++;
      }
    }));
  } finally {
    await browser.close();
  }
  console.log(JSON.stringify({ totals }));
  if (totals.failed) process.exitCode = 1;
}

main().catch(error => { console.error(error); process.exitCode = 1; });
