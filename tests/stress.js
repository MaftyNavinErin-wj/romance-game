'use strict';

const fs = require('node:fs');
const { fileURLToPath } = require('node:url');
const { performance } = require('node:perf_hooks');
const { ResourceLoader } = require('jsdom');
const { bootGame, captureState } = require('./smoke');

class LocalResources extends ResourceLoader {
  constructor() {
    super();
    this.files = new Map();
  }

  fetch(url) {
    if (!url.startsWith('file:') || !url.endsWith('.js')) return null;
    if (!this.files.has(url)) this.files.set(url, fs.readFileSync(fileURLToPath(url)));
    return Promise.resolve(this.files.get(url));
  }
}

const RESOURCE_KEYS = ['gold', 'wood', 'iron', 'horses'];
const resources = new LocalResources();
const scenarios = ['190', '214'];

function requireNonnegative(value, location) {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(location + ' = ' + String(value));
  }
}

function inspect(window, G) {
  const roster = new Map();
  const cityOwners = new Set();
  for (const [id, city] of Object.entries(G.cities)) {
    cityOwners.add(city.fac);
    requireNonnegative(city.storage, 'cities.' + id + '.storage');
    requireNonnegative(city.pop, 'cities.' + id + '.pop');
    requireNonnegative(city.garrison, 'cities.' + id + '.garrison');
  }
  for (const [fid, faction] of Object.entries(G.factions)) {
    for (const key of RESOURCE_KEYS) {
      requireNonnegative(faction.res?.[key], 'factions.' + fid + '.res.' + key);
    }
  }
  for (const [fid, generals] of Object.entries(G.generals)) {
    const rulers = [];
    for (const general of generals) {
      if (roster.has(general.name)) {
        throw new Error('duplicate roster general ' + general.name + ' in ' + roster.get(general.name) + ' and ' + fid);
      }
      roster.set(general.name, fid);
      if (general.role === 'ruler') rulers.push(general.name);
    }
    if (fid === 'rebel') continue;
    const ruler = window.getFactionRuler(fid);
    if (rulers.length > 1 || (rulers.length && rulers[0] !== ruler)
      || (cityOwners.has(fid) && rulers.length !== 1)) {
      throw new Error('ruler mismatch for ' + fid + ': accessor=' + ruler + ', roster=' + JSON.stringify(rulers));
    }
  }
  const prefects = new Set();
  for (const [cid, c] of Object.entries(G.cities)) {
    if (!c.prefect) continue;
    if (roster.get(c.prefect) !== c.fac || prefects.has(c.prefect)) {
      throw new Error('invalid prefect ' + c.prefect + ' in ' + cid + ' (' + c.fac + ')');
    }
    prefects.add(c.prefect);
  }
  for (const [fid, gens] of Object.entries(G.generals)) {
    for (const gen of gens) {
      const loyalty = G.genLoyalty[gen.name];
      if (loyalty != null && (!Number.isFinite(loyalty) || loyalty < 0 || loyalty > 100))
        throw new Error('invalid loyalty ' + gen.name + ' for ' + fid + ': ' + loyalty);
    }
  }
  const pool = new Set();
  for (const name of G.wildPool) {
    if (pool.has(name) || roster.has(name)) throw new Error('duplicate wild general ' + name);
    pool.add(name);
  }
  for (const name of G.deadGenerals || []) {
    if (pool.has(name) || roster.has(name)) throw new Error('deceased general returned ' + name);
  }
  const unitIds = new Set();
  const deployed = new Map();
  for (const unit of G.units) {
    if (!Object.hasOwn(G.factions, unit.fac)) throw new Error('unknown owner ' + unit.fac + ' for unit ' + unit.id);
    if (unitIds.has(unit.id)) throw new Error('duplicate unit ID ' + unit.id);
    unitIds.add(unit.id);
    if (unit.status === 'garrison') {
      const cityId = window.getUnitNodeId(unit);
      const city = G.cities[cityId];
      if (!city) {
        throw new Error('garrison outside city: ' + unit.id + ' (' + unit.fac + ') at ' + unit.hq + ',' + unit.hr);
      }
      if (city.fac !== unit.fac) {
        throw new Error('unit ' + unit.id + ' (' + unit.fac + ') garrisoned in ' + cityId + ' (' + city.fac + ')');
      }
    }
    if (unit.status === 'siege') {
      const target = G.cities[unit.siegeTarget];
      if (!target || target.fac === unit.fac)
        throw new Error('invalid siege ' + unit.id + ' (' + unit.fac + ') at ' + unit.siegeTarget);
    }
    for (const squad of unit.squads) {
      requireNonnegative(squad.troops, 'unit ' + unit.id + ' squad ' + squad.genName + ' troops');
      if (!squad.genName) continue;
      const owner = roster.get(squad.genName);
      // _triggerMinorRebellion reuses the same label for anonymous squads.
      if (unit.fac === 'rebel' && owner === undefined && squad.genName === '叛军') continue;
      if (owner !== unit.fac) {
        throw new Error('unit ' + unit.id + ' (' + unit.fac + ') general ' + squad.genName + ' belongs to ' + owner);
      }
      if (deployed.has(squad.genName)) {
        throw new Error('duplicate deployment ' + squad.genName + ' in ' + deployed.get(squad.genName) + ' and ' + unit.id);
      }
      deployed.set(squad.genName, unit.id);
    }
  }
}

async function advance(window) {
  let timeout;
  try {
    await Promise.race([
      window.nextTurn(),
      new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('nextTurn timed out after 30s')), 30000); }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

function saveProjection(window, G) {
  const { factions, cities, generals, units, top } = captureState(G);
  return {
    scenario: G.scenarioId, player: G.playerFac,
    turn: top.turn, year: top.year, season: top.seasonIdx,
    rulers: Object.fromEntries(Object.keys(factions).map(fid => [fid, window.getFactionRuler(fid)])),
    wildPool: [...G.wildPool], deadGenerals: [...(G.deadGenerals || [])].sort(),
    factions, cities, generals, units,
  };
}

function compareSave(before, after, path = 'G') {
  if (Object.is(before, after)) return;
  if (before === null || after === null || typeof before !== 'object' || typeof after !== 'object') {
    throw new Error('save round trip mismatch at ' + path + ': ' + JSON.stringify(before) + ' -> ' + JSON.stringify(after));
  }
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    compareSave(before[key], after[key], path + '.' + key);
  }
}

function checkSave(window, G) {
  const before = saveProjection(window, G);
  window._deserializeG(window._serializeG());
  compareSave(before, saveProjection(window, G));
  inspect(window, G);
}

async function run(scenario, index, limit, save) {
  const seed = 'project_romance_stress_' + index;
  const start = performance.now();
  let window;
  let G;
  let error;
  let completed = 0;
  let attempted = 0;
  let phase = 'init';
  let turnBefore;
  try {
    ({ window, G } = await bootGame(scenario, seed, {
      resources,
      onError: current => { error ??= current; },
    }));
    if (error) throw error;
    inspect(window, G);
    phase = 'advance';
    while (completed < limit) {
      attempted++;
      turnBefore = G.turn;
      await advance(window);
      if (error) throw error;
      if (G.turn !== turnBefore + 1) {
        throw new Error('nextTurn changed turn from ' + turnBefore + ' to ' + G.turn
          + '; pendingEvent=' + G._pendingEvent?.def?.id
          + '; eventQueue=' + G._eventQueue?.length
          + '; pendingSiegeAftermath=' + JSON.stringify(G._pendingSiegeAftermath));
      }
      completed++;
      inspect(window, G);
    }
    if (save) {
      phase = 'save';
      checkSave(window, G);
    }
    if (error) throw error;
    return { scenario, index, seed, completed, save, result: 'pass', ms: Math.round(performance.now() - start) };
  } catch (current) {
    return {
      scenario, index, seed, completed, phase, turnBefore, turn: G?.turn,
      result: 'fail', error: current.message, stack: current.stack,
      replay: 'node tests/stress.js ' + scenario + ' ' + index + ' 1 ' + Math.max(1, attempted) + (phase === 'save' ? ' --save' : ''),
      ms: Math.round(performance.now() - start),
    };
  } finally {
    window?.close();
  }
}

async function main() {
  const args = process.argv.slice(2);
  const save = args.at(-1) === '--save';
  if (save) args.pop();
  const [scenario = 'both', firstArg = '0', countArg = '100', turnsArg = '300', ...extra] = args;
  const [first, count, turns] = [firstArg, countArg, turnsArg].map(Number);
  if (extra.length || ![...scenarios, 'both'].includes(scenario)
    || ![first, count, turns].every(Number.isSafeInteger)
    || first < 0 || count < 1 || first + count > 100 || turns < 1 || turns > 300) {
    throw new Error('Usage: node tests/stress.js [190|214|both] [first seed index 0..99] [seed count] [turns 1..300] [--save]');
  }
  const start = performance.now();
  const totals = { pass: 0, fail: 0, turns: 0 };
  for (const id of scenario === 'both' ? scenarios : [scenario]) {
    for (let index = first; index < first + count; index++) {
      const result = await run(id, index, turns, save);
      totals[result.result]++;
      totals.turns += result.completed;
      console.log(JSON.stringify(result));
    }
  }
  console.log(JSON.stringify({ summary: totals, ms: Math.round(performance.now() - start) }));
  if (totals.fail) process.exitCode = 1;
}

module.exports = { inspect, requireNonnegative, saveProjection, compareSave, checkSave, RESOURCE_KEYS };

if (require.main === module) main().catch(error => {
  console.error(error.stack);
  process.exitCode = 1;
});
