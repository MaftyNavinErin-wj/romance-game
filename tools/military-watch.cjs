'use strict';

// node tools/military-watch.cjs 214 0 100
// Use "smoke" instead of a seed index for the 50-turn smoke series.
// Optional last argument: a smoke JSON to verify that instrumentation leaves each snapshot identical.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { ResourceLoader } = require('jsdom');
const { bootGame, captureState } = require('../tests/smoke');
const { inspect, checkSave } = require('../tests/stress');

class LocalOnly extends ResourceLoader {
  fetch(url, options) {
    return url.startsWith('file:') ? super.fetch(url, options) : null;
  }
}

async function main() {
  const [scenario, index = 'smoke', count = '50', baseline] = process.argv.slice(2);
  const limit = Number(count);
  assert.ok(Number.isInteger(limit) && limit > 0 && limit <= 2000);
  assert.ok(index === 'smoke' || /^\d+$/.test(index));
  const seed = index === 'smoke' ? 'project_romance_test_seed_001' : 'project_romance_stress_' + index;
  const expected = baseline && JSON.parse(fs.readFileSync(baseline, 'utf8'));
  if (expected) {
    assert.equal(expected.meta.scenario, scenario);
    assert.equal(expected.meta.seed, seed);
    assert.equal(expected.snapshots.length, limit + 1);
  }
  let failure;
  const {window: w, G} = await bootGame(scenario, seed, {
    resources: new LocalOnly(), onError: err => { failure ??= err; },
  });
  try {
    const calls = {}, observations = {};
    const cities = w.eval('CITY_MAP');
    const summary = u => [u.id, u.fac, u.squads[0]?.genName, u.hq, u.hr, u.status, u.siegeTarget];
    function sample(label, ...units) {
      const entry = observations[label] ??= { count: 0, first: [G.turn, ...units.map(summary)] };
      entry.count++;
    }
    function guards(phase) {
      calls[phase] = (calls[phase] || 0) + 1;
      for (const u of G.units) {
        if (u.status === 'garrison' && !G.cities[w.getUnitNodeId(u)]) {
          // Preserve the first failure even if a caller catches an exception or fixes it by turn end.
          failure ??= Error(JSON.stringify({ scenario, seed, turn: G.turn, phase, guard: summary(u) }));
        }
      }
    }
    for (const name of ['aiExecuteOrders','processUnitMovement','doRetreat','_resolveBattleEngagement','resolveSiegeBattle']) {
      const original = w[name];
      assert.equal(typeof original, 'function', name);
      w[name] = function (...args) {
        const result = original.apply(this, args);
        guards(name);
        return result;
      };
    }
    for (let i = 0; i <= limit; i++) {
      if (i) {
        const before = G.turn;
        await w.nextTurn();
        assert.equal(G.turn, before + 1);
      }
      if (failure) throw failure;
      inspect(w, G);
      if (expected) assert.deepEqual(JSON.parse(JSON.stringify(captureState(G))), expected.snapshots[i].state);
      const field = new Map();
      for (const u of G.units) {
        // Observations only. Breakout may legally overlap. Do not assume a design decision.
        if (u.status === 'siege') {
          if (w.isUnitOnWater(u)) sample('waterSiege', u);
          const target = cities[u.siegeTarget];
          if (!target || w.hexDist(u.hq, u.hr, target.q, target.r) !== 1) sample('offRingSiege', u);
        }
        if (u.status === 'march' && u.hexPath?.length) {
          const first = u.hexPath[0];
          const gap = w.hexDist(u.hq, u.hr, first.col, first.row);
          if (gap !== 1) sample('disconnectedMarch', u);
        }
        if (w.getUnitNodeId(u)) continue;
        const key = u.hq + ',' + u.hr;
        if (field.has(key)) sample('sharedField', field.get(key), u);
        else field.set(key, u);
      }
    }
    checkSave(w, G);
    if (failure) throw failure;
    console.log(JSON.stringify({scenario, seed, turns:limit, compared:expected ? limit+1 : 0, calls, observations}));
  } finally {
    w.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
