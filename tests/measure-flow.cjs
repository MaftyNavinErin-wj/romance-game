'use strict';

// node --expose-internals tests/measure-flow.cjs --all --jobs 3
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { JSDOM } = require('jsdom');
const { instrument, bootstrap } = require('./flow-instrument.cjs');
const { options, selectCases, versionFingerprint } = require('./measure-source-coverage.cjs');

const root = path.resolve(__dirname, '..');
const artifacts = path.join(__dirname, 'artifacts', 'flow');
const points = [];
function copyGame(copy) {
  const entry = 'project_romance_v181.html';
  const html = fs.readFileSync(path.join(root, entry), 'utf8');
  const dom = new JSDOM(html);
  const files = new Set([...dom.window.document.scripts].map(s => s.getAttribute('src'))
    .filter(src => /^src\/[^:]+\.js$/.test(src)));
  dom.window.close();
  const tests = fs.readdirSync(__dirname).filter(name => !['artifacts', 'baseline'].includes(name));
  for (const name of ['src', 'assets', 'package.json', ...tests.map(name => path.join('tests', name))]) {
    fs.cpSync(path.join(root, name), path.join(copy, name), {
      recursive: true,
      filter: file => !['artifacts', 'baseline'].includes(path.basename(file)),
    });
  }
  for (const file of files) {
    const target = path.join(copy, file);
    fs.writeFileSync(target, instrument(fs.readFileSync(target, 'utf8'), file, points));
  }
  const init = '<script>' + bootstrap(points.length) + '</script>\n';
  fs.writeFileSync(path.join(copy, entry), html.replace(/<script\b/i, match => init + match));
}

async function run(test, index, output, copy, hits) {
  const dir = path.join(output, 'case-' + index);
  fs.mkdirSync(dir);
  const log = fs.openSync(path.join(dir, 'test.log'), 'w');
  const args = [test.script, ...test.args];
  if (test.group === 'smoke') args.push(path.join(dir, 'smoke.json'));
  const hook = path.join(__dirname, 'flow-collect.cjs').split(path.sep).join('/');
  let code;
  try {
    code = await new Promise((resolve, reject) => {
      const proc = spawn(process.execPath, args, {
        cwd: copy,
        env: { ...process.env, PR_FLOW_DIR: dir, PR_FLOW_SIZE: String(points.length),
          NODE_OPTIONS: [process.env.NODE_OPTIONS, '--require "' + hook + '"'].filter(Boolean).join(' ') },
        stdio: ['ignore', log, log],
      });
      proc.once('error', reject);
      proc.once('close', resolve);
    });
  } finally {
    fs.closeSync(log);
  }
  const files = fs.readdirSync(dir).filter(name => name.endsWith('.hits'));
  const passed = code === 0 && files.length > 0;
  if (passed) {
    for (const name of files) {
      const data = fs.readFileSync(path.join(dir, name));
      if (data.length !== hits.length) throw new Error('Bad capture in ' + dir);
      for (let i = 0; i < hits.length; i++) hits[i] |= data[i];
    }
  }
  console.log(passed ? 'PASS' : 'FAIL', index, test.label);
  return { label: test.label, passed, code, captures: files.length };
}

async function main() {
  const flags = options(process.argv.slice(2));
  if (flags.merge.length || flags.shard || flags.list) throw new Error('Use --all, --include, --exclude or --group');
  const selected = selectCases(flags);
  if (!selected.length) throw new Error('Empty selection');
  fs.mkdirSync(artifacts, { recursive: true });
  const output = fs.mkdtempSync(path.join(artifacts, 'run-'));
  console.log(output);
  const copy = path.join(output, 'game');
  const fingerprint = versionFingerprint();
  copyGame(copy);
  if (fingerprint !== versionFingerprint()) throw new Error('Game changed while copying');
  const hits = new Uint8Array(points.length);
  const results = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(selected.length, flags.jobs) }, async () => {
    while (next < selected.length) {
      const index = next++;
      results[index] = await run(selected[index], index, output, copy, hits);
    }
  }));
  const summary = {};
  const missed = ['file\tline\tcolumn\tkind\tdetail\tmissing'];
  for (const [index, {file, line, column, kind, detail}] of points.entries()) {
    const metric = summary[kind] ??= { hit: 0, total: 0 };
    const outcomes = ['line', 'caseEntry'].includes(kind) ? ['entered'] : ['false', 'true'];
    const missing = outcomes.filter((_, bit) => !(hits[index] & (1 << bit)));
    metric.total += outcomes.length;
    metric.hit += outcomes.length - missing.length;
    if (missing.length) missed.push([file, line, column, kind, detail, missing.join(',')].join('\t'));
  }
  fs.writeFileSync(path.join(output, 'missed.tsv'), missed.join('\n') + '\n');
  fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify({ fingerprint, summary, results }, null, 2));
  console.log(summary);
  if (results.some(r => !r.passed)) process.exitCode = 1;
}
main().catch(error => { console.error(error); process.exitCode = 1; });
