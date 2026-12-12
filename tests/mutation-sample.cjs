'use strict';

// Run each regression on a disposable copy before and after breaking one rule.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const assert = require('node:assert/strict');

const mutations = [
  ['r8-ai-recruit', 'chains/military.js',
    'const goldCost = calcRecruitCost(fid, cityId, troops, troopDef.costMult || 1.0);',
    'const goldCost = 1 + calcRecruitCost(fid, cityId, troops, troopDef.costMult || 1.0);', /gold:/],
  ['r8-econ-supply-ownership', 'render/notifications.js',
    'destination?.fac!==G.playerFac||', '', /confirmFAOnce cannot ship/],
  ['r8-battle-deng-ai', 'chains/military.js',
    "applySkills('onCalcATK', {unit, terrain: ter})", "applySkills('onCalcATK', {unit})", /mountain|hill/],
  ['r8-ruler', 'chains/general.js',
    "if(getPrisonerRulerFaction(prisonerName)) return 'release';", '', /surrender/],
  ['r7-battle-succession', 'chains/general.js',
    'clanCandidates[0] || foundingCandidates[0]', 'foundingCandidates[0] || clanCandidates[0]', /程昱/],
  ['r10-ai-timeout', 'core/tick.js',
    'controller.abort();', '', /false !== true|old/],
  ['r12-ai-siege-move', 'chains/military.js',
    "if (unit.status === 'siege') { console.warn('[ClaudeAI] move: 围城中需先 cancel_siege', act.leader); return false; }",
    '', /deep-equal/],
  ['r12-siege-relief-arrival', 'chains/military.js',
    '              unit._arrivedThisTurn = true;', '', /xuchang/],
  ['r12-gentry-pressure-decay', 'chains/general.js',
    'total += decay.perTurn;', '', /row.total|0\.3|delta/i],
  ['r13-prefect-ruler', 'chains/general.js',
    "if(genName && city.fac && !G.generals[city.fac]?.some(g => g.name === genName && g.role !== 'ruler')) return false;",
    '', /denied|afterDenied/],
];

const root = path.resolve(__dirname, '..');
const output = path.join(__dirname, 'artifacts', 'mutation');
fs.mkdirSync(output, { recursive: true });
const copy = fs.mkdtempSync(path.join(output, 'run-'));
console.log(copy);
const names = fs.readdirSync(__dirname).filter(name => !['artifacts', 'baseline'].includes(name));
for (const name of ['src', 'assets', 'project_romance_v181.html', ...names.map(name => path.join('tests', name))]) {
  fs.cpSync(path.join(root, name), path.join(copy, name), { recursive: true });
}

function run(test, stage) {
  const result = spawnSync(process.execPath, ['tests/audit/full/' + test + '.cjs'], {
    cwd: copy, encoding: 'utf8', timeout: 150000,
  });
  if (result.error) throw result.error;
  const log = result.stdout + result.stderr;
  fs.writeFileSync(path.join(copy, test + '-' + stage + '.log'), log);
  return { code: result.status, log };
}

for (const [test, file, before, after, expected] of mutations) {
  const target = path.join(copy, 'src', file);
  const source = fs.readFileSync(target, 'utf8');
  assert.equal(source.split(before).length, 2, 'Expected a unique mutation site for ' + test);
  const control = run(test, 'control');
  assert.equal(control.code, 0, control.log);
  try {
    fs.writeFileSync(target, source.replace(before, after));
    const changed = run(test, 'changed');
    assert.equal(changed.code, 1, test + ' missed mutation');
    assert.match(changed.log, /AssertionError/);
    assert.match(changed.log, expected);
    console.log('CAUGHT', test);
  } finally {
    fs.writeFileSync(target, source);
  }
}
