'use strict';

// Run from the worktree with Node's permission model, granting only the two
// read roots used by the R75 replay and ../debug-all/src/chains/military.js.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const { ResourceLoader } = require('jsdom');
const { bootGame, captureState } = require('../tests/smoke');
const { inspect } = require('../tests/stress');

const root = path.resolve(__dirname, '..');
const military = path.join(root, 'src', 'chains', 'military.js');
const priorMilitary = path.join(root, '..', 'debug-all', 'src', 'chains', 'military.js');
const r71Blob = 'ec3b0d835575238bf1283fdb0fbc7c8e966b63c3';
const oldPursuitCondition = 'if(chaser && (chaser.hq !== oc || chaser.hr !== or)){';
const currentPursuitCondition = 'if(chaser && hexDist(chaser.hq, chaser.hr, oc, or) === 1){';
const frameCount = 51;
const seed = 'project_romance_test_seed_001';
const json = value => JSON.stringify(value);
const different = (before, after) => json(before) !== json(after);

class Offline extends ResourceLoader {
  constructor(replacement) {
    super();
    this.replacement = replacement;
    this.militaryLoads = 0;
  }

  fetch(url) {
    if (!url.startsWith('file:')) return null;
    const filename = fileURLToPath(url);
    if (!filename.startsWith(path.join(root, 'src') + path.sep)) return null;
    if (filename === military) {
      this.militaryLoads++;
      return Promise.resolve(this.replacement ?? fs.readFileSync(filename));
    }
    return Promise.resolve(fs.readFileSync(filename));
  }
}

function readFrames(round, scenario) {
  const filename = path.join(root, 'tests', 'artifacts', `accept${round}`, `current${scenario}.json`);
  const { meta, snapshots } = JSON.parse(fs.readFileSync(filename, 'utf8'));
  assert.equal(meta.scenario, scenario);
  assert.equal(meta.seed, seed);
  assert.equal(snapshots.length, frameCount);
  return snapshots.map(({ turn_index, state }, index) => {
    assert.equal(turn_index, index);
    assert.equal(state.top.turn, index + 1);
    return state;
  });
}

function watchPursuit(window, G) {
  const traces = [];
  const retreat = window.doRetreat;
  window.doRetreat = function (losers, winners, result, options) {
    const winner = winners?.[0];
    const loser = losers[0];
    const from = winner && [winner.hq, winner.hr];
    const to = loser && [loser.hq, loser.hr];
    const distance = from && to && window.hexDist(...from, ...to);
    const trace = distance > 1 && options?.advance !== false && ['full', 'partial'].includes(result)
      ? { turn: G.turn, winner: winner.squads[0]?.genName, loser: loser.squads[0]?.genName, result, from, to, distance }
      : null;
    const value = retreat.apply(this, arguments);
    if (trace) traces.push({ ...trace, after: [winner.hq, winner.hr] });
    return value;
  };
  return traces;
}

async function replay(scenario, replacement) {
  const resources = new Offline(replacement);
  const errors = [];
  const { window, G } = await bootGame(scenario, seed, { resources, onError: error => errors.push(String(error)) });
  try {
    assert.equal(resources.militaryLoads, 1);
    const traces = watchPursuit(window, G);
    const frames = [];
    for (let index = 0; index < frameCount; index++) {
      if (index) await window.nextTurn();
      assert.equal(G.turn, index + 1);
      inspect(window, G);
      frames.push(JSON.parse(json(captureState(G))));
    }
    assert.deepEqual(errors, []);
    return { frames, traces };
  } finally {
    window.close();
  }
}

function changedKeys(before, after) {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...keys].filter(key => different(before[key], after[key]));
}

function compare(before, after) {
  return before.flatMap((frame, index) => different(frame, after[index]) ? [{
    index, turn: index + 1, fields: changedKeys(frame, after[index]),
  }] : []);
}

function laterDifferences(before, after, changed) {
  const firstByField = {};
  let firstCityOwners;
  for (const { index, turn, fields } of changed) {
    for (const field of fields) firstByField[field] ??= turn;
    if (!firstCityOwners && fields.includes('cities')) {
      const owners = Object.entries(before[index].cities).flatMap(([id, city]) => {
        const oldOwner = city?.fac;
        const newOwner = after[index].cities[id]?.fac;
        return oldOwner === newOwner ? [] : [{ id, oldOwner, newOwner }];
      });
      if (owners.length) firstCityOwners = { turn, owners };
    }
  }
  return { firstByField, firstCityOwners };
}

function revertPursuitCondition(current, r71) {
  const marker = 'function doRetreat(';
  const previous = r71.toString('utf8');
  const source = current.toString('utf8');
  assert.equal(previous.split(oldPursuitCondition).length, 2);
  assert.equal(source.split(currentPursuitCondition).length, 2);
  assert.ok(previous.indexOf(oldPursuitCondition) > previous.indexOf(marker));
  assert.ok(source.indexOf(currentPursuitCondition) > source.indexOf(marker));
  const control = Buffer.from(source.replace(currentPursuitCondition, oldPursuitCondition));
  assert.ok(Buffer.from(control.toString('utf8').replace(oldPursuitCondition, currentPursuitCondition)).equals(current));
  return control;
}

async function run() {
  assert.ok(process.permission && !process.permission.has('child') && !process.permission.has('fs.write'));
  require('node:net').Socket.prototype.connect = () => { throw new Error('Network disabled'); };
  const scenario = process.argv[2];
  assert.ok(['190', '214'].includes(scenario), 'Expected scenario 190 or 214');
  const replacement = fs.readFileSync(priorMilitary);
  const hash = crypto.createHash('sha1').update(`blob ${replacement.length}\0`).update(replacement).digest('hex');
  assert.equal(hash, r71Blob);
  const candidate = fs.readFileSync(military);
  assert.ok(!replacement.equals(candidate));
  const pursuitReplacement = revertPursuitCondition(candidate, replacement);

  const r71 = readFrames(71, scenario);
  const r72 = readFrames(72, scenario);
  const current = await replay(scenario);
  const control = await replay(scenario, replacement);
  const pursuitOnly = await replay(scenario, pursuitReplacement);
  const currentVsR71 = compare(r71, current.frames);
  const currentVsR72 = compare(r72, current.frames);
  const controlVsR71 = compare(r71, control.frames);
  const controlVsR72 = compare(r72, control.frames);
  const pursuitOnlyVsR71 = compare(r71, pursuitOnly.frames);
  const pursuitOnlyVsR72 = compare(r72, pursuitOnly.frames);
  const first = currentVsR71[0];
  const cutoff = first?.turn ?? 0;
  const traceAtFirstDifference = {
    r71Military: control.traces.filter(trace => trace.turn === cutoff),
    r71PursuitOnly: pursuitOnly.traces.filter(trace => trace.turn === cutoff),
    current: current.traces.filter(trace => trace.turn === cutoff),
  };
  console.log(json({
    scenario, seed, frameCount, r71MilitaryBlob: hash,
    changedFrames: {
      currentVsR71: currentVsR71.length, currentVsR72: currentVsR72.length,
      controlVsR71: controlVsR71.length, controlVsR72: controlVsR72.length,
      pursuitOnlyVsR71: pursuitOnlyVsR71.length, pursuitOnlyVsR72: pursuitOnlyVsR72.length,
    },
    first, traceAtFirstDifference,
    ...laterDifferences(r71, current.frames, currentVsR71),
    widePursuits: { r71Military: control.traces, current: current.traces },
    frames: currentVsR71,
  }));
  assert.deepEqual(currentVsR72, []);
  assert.deepEqual(controlVsR71, []);
  assert.deepEqual(pursuitOnlyVsR71, []);
}

run().catch(error => { console.error(error); process.exitCode = 1; });
