'use strict';

// node --expose-internals tests/measure-source-coverage.cjs
// Add --browser for the Chrome roster and event matrix, or --browser-options to include event alternatives.
// Counts source-defined JavaScript function entries in the selected runs.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const { coverageFile } = require('./browser-source-coverage.cjs');
const { parse } = require('internal/deps/acorn/acorn/dist/acorn');
const { JSDOM } = require('jsdom');

const root = path.resolve(__dirname, '..');
const entry = path.join(root, 'project_romance_v181.html');
const scenarios = ['190', '214'];
const artifactRoot = path.join(__dirname, 'artifacts', 'source-coverage');
let output;

function readEntryScripts() {
  const dom = new JSDOM(fs.readFileSync(entry, 'utf8'), { includeNodeLocations: true });
  const scripts = [...dom.window.document.scripts].map(script => {
    const src = script.getAttribute('src');
    if (!src) {
      const loc = dom.nodeLocation(script);
      return { file: entry, source: script.textContent, lineOffset: loc.startTag.endLine - 1, inline: true };
    }
    if (!/^src\/[^:]+\.js$/.test(src)) return null;
    const file = path.resolve(root, src);
    return { file, source: fs.readFileSync(file, 'utf8'), lineOffset: 0, inline: false };
  }).filter(Boolean);
  dom.window.close();
  return scripts;
}

function sourceFunctions(script) {
  const ast = parse(script.source, { ecmaVersion: 'latest', locations: true });
  const functions = [];
  function walk(node, parent) {
    if (/^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(node.type)) {
      const method = parent?.type === 'MethodDefinition' ||
        (parent?.type === 'Property' && (parent.method || parent.kind !== 'init'));
      const name = node.id?.name ?? parent?.key?.name ?? parent?.key?.value ??
        (parent?.type === 'VariableDeclarator' ? parent.id.name : undefined) ?? '<anonymous>';
      functions.push({
        name,
        line: (method ? parent : node).loc.start.line + script.lineOffset,
        column: (method ? parent : node).loc.start.column + 1,
        starts: method ? [parent.start, parent.key.start, node.start] : [node.start],
        end: node.end,
      });
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) {
        for (const child of value) if (child?.type) walk(child, node);
      } else if (value?.type) {
        walk(value, node);
      }
    }
  }
  walk(ast, null);
  return functions;
}

function sourceRanges(script, result) {
  const file = relative(script.file);
  const matches = result.entries.filter(item => {
    const range = item.functions[0]?.ranges[0];
    return item.file === file && range?.startOffset === 0 && range.endOffset === script.source.length;
  });
  const ranges = new Map();
  let bodyExecuted = false;
  for (const item of matches) {
    const [scriptBody, ...functions] = item.functions;
    bodyExecuted ||= scriptBody.ranges[0].count > 0;
    for (const fn of functions) {
      const range = fn.ranges[0];
      const key = range.startOffset + ':' + range.endOffset;
      ranges.set(key, { name: fn.functionName, ...range, count: (ranges.get(key)?.count ?? 0) + range.count });
    }
  }
  return { file, ranges, bodyExecuted };
}

function relative(file) {
  return path.relative(root, file).split(path.sep).join('/');
}
function report(scripts, results, fingerprint) {
  const unmatchedRanges = [];
  const runs = results.filter(run => run.status === 'passed');
  const indexed = scripts.map(script => {
    const file = relative(script.file);
    const rows = sourceFunctions(script).map(fn => ({
      file, line: fn.line, column: fn.column, name: fn.name, inline: script.inline,
      counts: [], starts: [...new Set(fn.starts)], end: fn.end,
    }));
    return { script, file, rows, executed: false };
  });
  for (const run of runs) {
    // Keep only one case's V8 data in memory. Rows retain the function counts.
    const captured = JSON.parse(fs.readFileSync(run.resultPath, 'utf8'));
    for (const item of indexed) {
      const { ranges, bodyExecuted } = sourceRanges(item.script, captured);
      item.executed ||= bodyExecuted;
      for (const row of item.rows) {
        const keys = row.starts.map(start => start + ':' + row.end).filter(key => ranges.has(key));
        if (keys.length > 1) throw new Error('Ambiguous function match at ' + row.file + ':' + row.line);
        row.counts.push(keys.length ? ranges.get(keys[0]).count : null);
        if (keys.length) ranges.delete(keys[0]);
      }
      for (const range of ranges.values()) unmatchedRanges.push({ file: item.file, run: run.label, ...range });
    }
  }
  const rows = indexed.flatMap(item => item.rows.map(({ starts, end, ...row }) => row));
  const files = indexed.map(({ file, script, executed }) => ({ file, inline: script.inline, executed }));
  const summary = Object.fromEntries([['externalJS', false], ['htmlInline', true]].map(([name, inline]) => {
    const functions = rows.filter(row => row.inline === inline);
    const summarize = select => {
      const counts = functions.map(select);
      return {
        executed: counts.filter(count => count > 0).length,
        mapped: counts.filter(count => count !== null).length,
        sourceFunctions: counts.length,
      };
    };
    const subset = select => summarize(row => {
      const counts = row.counts.filter((count, index) => count !== null && select(runs[index]));
      return counts.length ? Math.max(...counts) : null;
    });
    return [name, {
      executedScriptBodies: files.filter(file => file.inline === inline && file.executed).length,
      smokeUnion: subset(run => run.group === 'smoke'),
      browserUnion: subset(run => run.group === 'browser'),
      smokeAndBrowserUnion: subset(run => ['smoke', 'browser'].includes(run.group)),
      union: subset(() => true),
      individual: Object.fromEntries(runs.map((run, index) => [run.label, summarize(row => row.counts[index])])),
    }];
  }));
  return {
    version: 1,
    fingerprint,
    node: process.version,
    v8: process.versions.v8,
    runs: runs.map(run => run.label),
    results: results.map(({ resultPath, ...metadata }) => metadata),
    countDefinition: 'AST function entry by exact V8 outer range. Null means no matching range. Browser runs include external entry scripts and exact-text matches of HTML inline source, using local font fallbacks. Failed runs contribute no coverage.',
    summary,
    files,
    functions: rows,
    unmatchedRanges,
  };
}

const legacyNames = [
  'ai_billet_retainer', 'ai_migration', 'scenario_ai_personality', 'wild_recruit_chance',
  'wild_recruit_technology', 'strategist_bonus', 'death_hook', 'reputation_zero',
  'battle_casualties', 'city_famine', 'big_city_food_technology', 'court_production_decrees',
  'prefect_production_technology', 'tax_refresh', 'grain_transfer', 'recruit_civic_impact',
  'offices_regression', 'gentry_batch_loyalty', 'diplomacy_regression', 'fire_attack',
  'march_road_ap', 'siege_defender_challenge', 'research_prefect_eligibility', 'pending_event_save',
  'event_queue_same_turn', 'vassal_offer', 'siege_aftermath_save', 'save_tick_calendar',
  'peace_court_save', 'player_event_paths',
];

function cases() {
  const make = (group, script, args = [], label = [script, ...args].join(' ')) =>
    ({ group, script, args, label });
  const audit = (script, args = []) => make('audit', 'tests/audit/full/' + script + '.cjs', args);
  // Static validators, historical comparison and inventory tools do not play the game.
  const activeNames = [
    'battle_confirm_save', 'envoy_intel_save', 'fast_forward_prisoners', 'field_auto_duel', 'field_retreat',
    'siege_sortie', 'research_host_duration', 'scenario_advance', 'scenario_flow', 'scenario_reset',
    'stats_history_save', 'visual_appoint', 'visual_boot', 'visual_event_queue',
  ];
  const { suites } = require('./rules/run.cjs');
  const rules = Object.values(suites).flatMap(commands =>
    commands.map(([script, ...args]) => make('rules', 'tests/rules/' + script, args)));
  const auditCommands = [
    ['r5-envoy-slot'], ['r6-camp-assault'], ['r7-raid-initiative'], ['r7-battle-queue'],
    ['r7-battle-succession'], ['r7-annihilation'], ['r7-siege-garrison'], ['army-expand'], ['building-rumor'], ['economy_browser', ['--assert-signing-log', '--assert-display']],
    ['events'], ['gentry-writes'], ['load-cache'], ['map_ui'], ['people', ['--verify']],
    ['personnel-conflict'], ['personnel-options'], ['r3-diplomatic-effects'], ['r3-population-quality'],
    ['r3-riot-save'], ['research-charm-exp'], ['retreat-loss'], ['round2-events'],
    ...['starvation', 'battle', 'deadline-save-multiple', 'expired', 'already-zero', 'desertion',
      'rations-control', 'rations', 'rations-legacy'].map(mode => ['round2-supply', [mode]]),
    ['scenario'], ['shared-events'], ['siege-arrival-save'],
    ['starving-target'], ['starving-target', ['--decline']],
  ];
  const standalone = fs.readdirSync(path.join(__dirname, 'audit/full'))
    .filter(name => /^r(?:4|8|9|[12][0-9]|3[0-9])-[\w-]+\.cjs$/.test(name)).map(name =>
      audit(name.slice(0, -4), name === 'r4-diplomacy.cjs' ? ['--verify'] : []));
  return [
    ...scenarios.map(scenario => make('smoke', 'tests/smoke.js', [scenario], scenario)),
    make('browser', 'tests/audit/full/start-roster.cjs', [], 'browserStarts'),
    make('browser', 'tests/player_event_matrix.js', [], 'browserMatrix'),
    make('browser', 'tests/audit/full/event-options.cjs', [], 'browserOptions'),
    ...legacyNames.map(name => make('legacy', 'tests/' + name + '.js')),
    make('active', 'tests/peace_court_save.js', ['--with-envoy']),
    ...activeNames.map(name => make('active', 'tests/' + name + '.js')),
    ...[24, 26, 27, 29, 30, 33, 60].map(issue => make('active', 'tests/economy_audit.js', [String(issue)])),
    ...rules,
    ...auditCommands.map(([script, args]) => audit(script, args)),
    ...standalone,
    make('audit', 'tests/audit/r33-compensation-repro.cjs'),
    make('audit', 'tests/audit/r33-lure-repro.cjs'),
    make('audit', 'tests/audit/r34-econ-invalid-policy-repro.cjs'),
    make('audit', 'tests/audit/r34-ma-stale-truce-repro.cjs'),
    make('audit', 'tests/audit/r35-mil-march-friendly-overlap-repro.cjs'),
    make('audit', 'tests/audit/r36-dip-ai-scheme-cooldown-repro.cjs'),
    make('audit', 'tests/audit/r37-people-faction-tooltip-repro.cjs'),
    make('audit', 'tests/audit/r38-event-recall-stranded-repro.cjs'),
    make('audit', 'tests/audit/poach-selection-repro.cjs'),
    make('audit', 'tests/audit/map-target-repro.cjs'),
    make('audit', 'tests/audit/hidden-arrival-repro.cjs'),
    make('audit', 'tests/audit/declare-mandate-repro.cjs'),
    make('audit', 'tests/audit/loyalty-detail-repro.cjs'),
    // Exercise late-game decisions in both measurement modes, independently of the full seed sweep.
    ...['190', '214'].flatMap(scenario => ['0', '63'].map(seed =>
      make('audit', 'tests/stress-chrome.cjs', [scenario, seed, '1', '300', '1']))),
  ];
}

function executableFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(item => {
    const file = path.join(directory, item.name);
    if (item.isDirectory() && !['artifacts', 'baseline'].includes(item.name)) return executableFiles(file);
    return item.isFile() && /\.(?:js|cjs)$/.test(item.name) ? [file] : [];
  });
}

function versionFingerprint() {
  const hash = createHash('sha256');
  hash.update(process.version);
  hash.update(JSON.stringify(process.versions));
  for (const name of ['jsdom', 'playwright-core']) hash.update(require(name + '/package.json').version);
  for (const file of [entry, path.join(root, 'package.json'),
    ...executableFiles(path.join(root, 'src')), ...executableFiles(__dirname),
    ...fs.readdirSync(path.join(__dirname, 'fixtures')).map(name => path.join(__dirname, 'fixtures', name))].sort()) {
    hash.update(relative(file) + '\0');
    hash.update(createHash('sha256').update(fs.readFileSync(file)).digest());
  }
  return hash.digest('hex');
}

async function runTest(test, index, fingerprint, allowed) {
  const raw = path.join(output, 'case-' + index);
  const snapshotPath = path.join(raw, 'smoke.json');
  fs.mkdirSync(raw);
  const log = path.join(raw, 'test.log');
  const args = [...test.args];
  if (test.group === 'smoke') args.push(snapshotPath);
  const hook = path.join(__dirname, 'browser-source-coverage.cjs').split(path.sep).join('/');
  const fd = fs.openSync(log, 'w');
  let exitCode;
  let signal;
  let error;
  try {
    ({ exitCode, signal } = await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [path.join(root, test.script), ...args], {
        cwd: root,
        env: { ...process.env, PR_COVERAGE_RAW: raw, PR_COVERAGE_ROOT: root, NODE_V8_COVERAGE: raw,
          NODE_OPTIONS: [process.env.NODE_OPTIONS, '--require "' + hook + '"'].filter(Boolean).join(' ') },
        stdio: ['ignore', fd, fd],
      });
      child.once('error', reject);
      child.once('close', (exitCode, signal) => resolve({ exitCode, signal }));
    }));
  } catch (failure) {
    error = failure.message;
  } finally {
    fs.closeSync(fd);
  }
  const entries = [];
  const browsers = [];
  try {
    for (const filename of fs.readdirSync(raw)) {
      if (!/^(coverage|browser)-.*\.json$/.test(filename)) continue;
      const data = JSON.parse(fs.readFileSync(path.join(raw, filename), 'utf8'));
      if (filename.startsWith('browser-')) {
        browsers.push({ version: data.browserVersion, pages: data.pages });
        entries.push(...data.entries.filter(item => allowed.has(item.file)));
        fs.unlinkSync(path.join(raw, filename));
      } else {
        for (const { url, functions } of data.result) {
          const file = coverageFile(url, root);
          if (allowed.has(file)) entries.push({ file, functions });
        }
        fs.unlinkSync(path.join(raw, filename));
      }
    }
    if (exitCode !== 0) throw new Error(error ?? 'Exit ' + (signal ?? exitCode));
    if (!entries.some(item => item.file.startsWith('src/'))) throw new Error('No executed game source captured');
    if (test.group === 'smoke') {
      const snapshot = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
      if (snapshot.meta?.turns !== 50 || snapshot.snapshots.length !== 51) {
        throw new Error('Expected 50 smoke turns and 51 snapshots');
      }
      if ([...allowed].some(file => !entries.some(item => item.file === file && item.functions[0]?.ranges[0].count > 0))) {
        throw new Error('Smoke did not execute every entry script');
      }
    }
  } catch (failure) {
    error = failure.message;
  }
  const status = error ? 'failed' : 'passed';
  const result = { ...test, fingerprint, status, exitCode, signal, browsers, error, log };
  const resultPath = path.join(raw, 'result.json');
  fs.writeFileSync(resultPath, JSON.stringify({ ...result, entries: status === 'passed' ? entries : [] }) + '\n');
  console.log(status.toUpperCase() + ' ' + test.label + (error ? ' (' + error + ', ' + log + ')' : ''));
  return { ...result, resultPath };
}

function readResults(directory, fingerprint) {
  const files = fs.readdirSync(directory, { withFileTypes: true })
    .filter(item => item.isDirectory() && /^case-\d+$/.test(item.name))
    .map(item => path.join(directory, item.name, 'result.json'));
  if (!files.length) throw new Error('No coverage cases in ' + directory);
  return files.map(file => {
    const { entries, ...run } = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (run.fingerprint !== fingerprint) throw new Error('Incompatible coverage result: ' + file);
    run.log = path.join(path.dirname(file), 'test.log');
    return { ...run, resultPath: file };
  });
}

function options(argv) {
  const flags = { groups: [], includes: [], excludes: [], merge: [], jobs: 1 };
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--all') flags.all = true;
    else if (arg === '--browser') flags.browser = true;
    else if (arg === '--browser-options') flags.browserOptions = true;
    else if (arg === '--list') flags.list = true;
    else if (['--group', '--include', '--exclude', '--merge', '--jobs', '--shard'].includes(arg)) {
      const value = argv[++index];
      if (!value || value.startsWith('--')) throw new Error('Expected a value after ' + arg);
      const normalized = value.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/$/, '');
      if (arg === '--group') flags.groups.push(value);
      if (arg === '--include') flags.includes.push(normalized);
      if (arg === '--exclude') flags.excludes.push(normalized);
      if (arg === '--merge') flags.merge.push(value);
      if (arg === '--jobs') flags.jobs = Number(value);
      if (arg === '--shard') flags.shard = value;
    } else throw new Error('Unknown option: ' + arg);
  }
  if (!Number.isInteger(flags.jobs) || flags.jobs < 1) throw new Error('--jobs must be a positive integer');
  if (flags.groups.some(group => !['smoke', 'browser', 'legacy', 'active', 'rules', 'audit'].includes(group))) {
    throw new Error('Unknown group');
  }
  return flags;
}

function selectCases(flags) {
  const catalog = cases();
  const matches = (test, selector) => test.script === selector || test.label === selector ||
    test.script.startsWith(selector + '/');
  for (const include of flags.includes) {
    if (catalog.some(test => matches(test, include))) continue;
    if (!/^tests\/.+\.(?:js|cjs)$/.test(include) || !fs.existsSync(path.join(root, include)) ||
        !relative(path.resolve(root, include)).startsWith('tests/')) {
      throw new Error('Unknown test selector: ' + include);
    }
    if (['tests/compare.js', 'tests/rules/run.cjs', 'tests/measure-source-coverage.cjs'].includes(include)) {
      throw new Error('Select supported coverage test commands instead of ' + include);
    }
    catalog.push({ group: 'selected', script: include, args: [], label: include });
  }
  const selecting = flags.all || flags.groups.length || flags.includes.length || flags.browser || flags.browserOptions;
  return catalog.filter(test => {
    const explicitlySelected = flags.all || flags.groups.includes(test.group) ||
      flags.includes.some(selector => matches(test, selector));
    const defaultSelected = (!selecting && !flags.merge.length && test.group === 'smoke') ||
      ((flags.browser || flags.browserOptions) && (test.group === 'smoke' ||
        (test.group === 'browser' && (flags.browserOptions || test.label !== 'browserOptions'))));
    return (explicitlySelected || defaultSelected) && !flags.excludes.some(selector => matches(test, selector));
  });
}

async function main() {
  if (process.env.PR_EVENT_SUPPORT_FIXED === '0') throw new Error('Historical event assertions are excluded');
  const flags = options(process.argv.slice(2));
  let selected = selectCases(flags);
  if (flags.shard) {
    const match = /^(\d+)\/(\d+)$/.exec(flags.shard);
    if (!match || +match[1] < 1 || +match[1] > +match[2]) throw new Error('--shard must be INDEX/TOTAL');
    selected = selected.filter((_, index) => index % +match[2] === +match[1] - 1);
  }
  if (flags.list) {
    for (const test of selected) console.log(test.group + '\t' + test.label + '\tnode ' + [test.script, ...test.args].join(' '));
    return;
  }
  if (!selected.length && !flags.merge.length) throw new Error('No selected test cases');
  fs.mkdirSync(artifactRoot, { recursive: true });
  output = fs.mkdtempSync(path.join(artifactRoot, 'run-'));
  const scripts = readEntryScripts();
  const allowed = new Set(scripts.map(script => relative(script.file)));
  const fingerprint = versionFingerprint();
  const results = new Map();
  for (const directory of flags.merge) {
    for (const result of readResults(directory, fingerprint)) {
      const previous = results.get(result.label);
      if (previous?.status === 'passed' && result.status === 'passed') {
        throw new Error('Duplicate passing coverage case: ' + result.label);
      }
      if (previous?.status !== 'passed') results.set(result.label, result);
    }
  }
  const pending = selected.filter(test => results.get(test.label)?.status !== 'passed');
  console.log('Reports: ' + output);
  let next = 0;
  const measured = await Promise.all(Array.from({ length: Math.min(flags.jobs, pending.length) }, async () => {
    const completed = [];
    while (next < pending.length) {
      const index = next++;
      completed.push(await runTest(pending[index], index, fingerprint, allowed));
    }
    return completed;
  }));
  for (const result of measured.flat()) results.set(result.label, result);
  // Store all selected artifacts locally so future merges can consume this directory alone.
  for (const [index, result] of [...results.values()].entries()) {
    if (path.dirname(path.dirname(result.log)) === output) continue;
    const caseDir = path.join(output, 'case-' + (pending.length + index));
    fs.mkdirSync(caseDir);
    fs.copyFileSync(result.log, path.join(caseDir, 'test.log'));
    result.log = path.join(caseDir, 'test.log');
    const copied = path.join(caseDir, 'result.json');
    fs.copyFileSync(result.resultPath, copied);
    result.resultPath = copied;
  }
  const result = report(scripts, [...results.values()].sort((a, b) => a.label.localeCompare(b.label)), fingerprint);
  fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(result, null, 2) + '\n');
  const missed = result.functions.filter(row => !row.counts.some(count => count > 0));
  fs.writeFileSync(path.join(output, 'unhit.tsv'), [
    ['file', 'line', 'column', 'function', ...result.runs].join('\t'),
    ...missed.map(row => [row.file, row.line, row.column, row.name, ...row.counts.map(count => count ?? 'unmapped')].join('\t')),
  ].join('\n') + '\n');
  console.log(JSON.stringify(Object.fromEntries(Object.entries(result.summary).map(([scope, { individual, ...union }]) => [scope, union])), null, 2));
  const failures = result.results.filter(run => run.status === 'failed');
  if (failures.length) {
    console.error('Failed: ' + failures.map(run => run.label + ' (' + run.log + ')').join(', '));
    process.exitCode = 1;
  }
}

module.exports = { options, selectCases, versionFingerprint, readEntryScripts, report };

if (require.main === module) main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
