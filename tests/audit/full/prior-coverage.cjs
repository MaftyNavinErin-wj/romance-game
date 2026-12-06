'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../../..');
const baseline = 'fac6b7c';
const baselineFile = 'docs/memory/2026-12-06-source-unhit.tsv';
const usage = 'Usage: node tests/audit/full/prior-coverage.cjs REPORT.json [OUTPUT_DIRECTORY] [REPORT_SOURCE_REVISION]';

function git(args) {
  return execFileSync('git', ['-c', 'safe.directory=' + root.replaceAll('\\', '/'), ...args], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
}

function priorRows(tsv) {
  const [header, ...lines] = tsv.trimEnd().split(/\r?\n/);
  if (!header.startsWith('file\tline\tcolumn\tfunction\t')) {
    throw new Error('Unexpected baseline TSV header');
  }
  return lines.map(text => {
    const [file, line, column, name] = text.split('\t');
    if (!file || !name || !/^\d+$/.test(line) || !/^\d+$/.test(column)) {
      throw new Error('Invalid baseline TSV row: ' + text);
    }
    return { file, line: Number(line), column: Number(column), name };
  });
}

function changedFiles(diff) {
  const changes = new Map();
  for (const patch of diff.split(/^diff --git /m).slice(1)) {
    const renamedFrom = patch.match(/^rename from (.+)$/m)?.[1];
    const renamedTo = patch.match(/^rename to (.+)$/m)?.[1];
    const oldFile = renamedFrom ?? patch.match(/^--- a\/(.+?)\t?$/m)?.[1];
    if (!oldFile) continue;
    const newFile = renamedTo ?? patch.match(/^\+\+\+ b\/(.+?)\t?$/m)?.[1];
    const hunks = [...patch.matchAll(/^@@ -(\d+)(?:,(\d+))? \+\d+(?:,(\d+))? @@/gm)]
      .map(([, start, oldLength = '1', newLength = '1']) => ({
        start: Number(start), oldLength: Number(oldLength), newLength: Number(newLength),
      }));
    changes.set(oldFile, { newFile, hunks });
  }
  return changes;
}

function translate(row, changes) {
  const change = changes.get(row.file);
  if (!change) return { file: row.file, line: row.line };
  if (!change.newFile) return { reason: 'file-deleted' };
  let offset = 0;
  for (const { start, oldLength, newLength } of change.hunks) {
    // An insertion starts after the reported old line. A replacement starts on it.
    if (row.line < start || (oldLength === 0 && row.line === start)) break;
    if (row.line < start + oldLength) return { file: change.newFile, reason: 'declaration-line-changed' };
    offset += newLength - oldLength;
  }
  return { file: change.newFile, line: row.line + offset };
}

function key(file, line, column, name) {
  return JSON.stringify([file, line, column, name]);
}

function reconcile(rows, report, changes) {
  const reportedFiles = new Set(report.files.map(row => row.file));
  const functions = new Map();
  for (const fn of report.functions) {
    const id = key(fn.file, fn.line, fn.column, fn.name);
    if (!functions.has(id)) functions.set(id, []);
    functions.get(id).push(fn);
  }

  return rows.map(row => {
    const { file, line, reason } = translate(row, changes);
    const result = { ...row, currentFile: file, currentLine: line };
    const unresolved = cause => ({ ...result, status: 'unresolved', reason: cause });
    if (reason) return unresolved(reason);
    if (!reportedFiles.has(file)) return unresolved('file-not-reported');
    const matches = functions.get(key(file, line, row.column, row.name)) || [];
    if (matches.length !== 1) return unresolved(matches.length ? 'ambiguous-declaration' : 'declaration-not-found');
    const { counts } = matches[0];
    const executedRuns = report.runs.filter((_, i) => counts[i] > 0);
    return {
      ...result,
      counts,
      executedRuns,
      status: executedRuns.length ? 'executed' : 'still-unexecuted',
      reason: counts.every(count => count === null) ? 'no-matching-range' : '',
    };
  });
}

function totals(rows) {
  const count = status => rows.filter(row => row.status === status).length;
  return {
    priorUnhit: rows.length,
    executed: count('executed'),
    stillUnexecuted: count('still-unexecuted'),
    unresolved: count('unresolved'),
    stillUnexecutedWithoutMatchingRange: rows.filter(row => row.reason === 'no-matching-range').length,
  };
}

function writeTsv(out, rows, runs) {
  const header = ['oldFile', 'oldLine', 'oldColumn', 'function', 'currentFile', 'currentLine',
    'status', 'reason', 'executedRuns', ...runs];
  const data = rows.map(row => [
    row.file, row.line, row.column, row.name, row.currentFile, row.currentLine,
    row.status, row.reason, row.executedRuns?.join(', '),
    ...runs.map((_, i) => !row.counts ? '' : i >= row.counts.length
      ? 'not measured' : (row.counts[i] ?? 'unmapped')),
  ]);
  fs.writeFileSync(out, [header, ...data].map(fields => fields.join('\t')).join('\n') + '\n');
}

function main() {
  const [reportArg, outputArg, sourceRevision, ...extra] = process.argv.slice(2);
  if (!reportArg || extra.length) throw new Error(usage);
  const reportPath = path.resolve(reportArg);
  const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
  if (!Array.isArray(report.functions) || !Array.isArray(report.files) || !Array.isArray(report.runs)) {
    throw new Error('Expected report.json produced by tests/measure-source-coverage.cjs');
  }
  const prior = priorRows(git(['show', baseline + ':' + baselineFile]));
  const head = sourceRevision && git(['rev-parse', '--verify', sourceRevision + '^{commit}']).trim();
  const diff = git(['-c', 'core.quotePath=false', 'diff', '--no-color', '--no-ext-diff', '--no-textconv',
    '--find-renames', '--no-indent-heuristic', '-U0', baseline, ...(head ? [head] : []),
    '--', ...new Set(prior.map(row => row.file).concat(report.files.map(row => row.file)))]);
  const classified = reconcile(prior, report, changedFiles(diff));
  const groups = {
    externalJS: classified.filter(row => !row.file.endsWith('.html')),
    htmlInline: classified.filter(row => row.file.endsWith('.html')),
  };
  const output = path.resolve(outputArg || path.join(path.dirname(reportPath), 'prior-coverage'));
  fs.mkdirSync(output, { recursive: true });
  for (const [group, rows] of Object.entries(groups)) {
    writeTsv(path.join(output, group + '.tsv'), rows, report.runs);
  }
  const summary = {
    baseline: git(['rev-parse', baseline]).trim(),
    baselineFile,
    report: reportPath,
    reportSource: head || 'current tracked working tree',
    runs: report.runs,
    matchRule: 'Unedited declaration line mapped through zero-context Git hunks, then exact column and function name. Changed or missing declarations remain unresolved.',
    ...Object.fromEntries(Object.entries(groups).map(([group, rows]) => [group, totals(rows)])),
  };
  fs.writeFileSync(path.join(output, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
  console.log(JSON.stringify(summary, null, 2));
  console.log('Reports: ' + output);
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
