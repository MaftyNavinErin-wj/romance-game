'use strict';

// node --expose-internals tests/measure-source-coverage.cjs
// Add --browser for the Chrome roster and event matrix, or --browser-options to include event alternatives.
// Counts source-defined JavaScript function entries in the selected runs.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { fileURLToPath } = require('node:url');
const { parse } = require('internal/deps/acorn/acorn/dist/acorn');
const { JSDOM } = require('jsdom');

const root = path.resolve(__dirname, '..');
const entry = path.join(root, 'project_romance_v181.html');
const scenarios = ['190', '214'];
const artifactRoot = path.join(__dirname, 'artifacts', 'source-coverage');
fs.mkdirSync(artifactRoot, { recursive: true });
const output = fs.mkdtempSync(path.join(artifactRoot, 'run-'));

function measureScenario(scenario) {
  const rawPath = path.join(output, scenario);
  const snapshotPath = path.join(output, scenario + '-smoke.json');
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(__dirname, 'smoke.js'), scenario, snapshotPath], {
      cwd: root,
      env: { ...process.env, NODE_V8_COVERAGE: rawPath },
      stdio: 'inherit',
    });
    child.once('error', reject);
    child.once('close', code => {
      if (code !== 0) return reject(new Error('Smoke failed for ' + scenario + ' with exit code ' + code));
      try {
        const snapshot = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
        if (snapshot.meta?.turns !== 50 || snapshot.snapshots.length !== 51) {
          throw new Error('Expected 50 smoke turns and 51 snapshots for ' + scenario);
        }
        const reports = fs.readdirSync(rawPath).filter(name => /^coverage-.*\.json$/.test(name));
        if (reports.length !== 1) throw new Error('Expected one V8 report for ' + scenario);
        resolve(JSON.parse(fs.readFileSync(path.join(rawPath, reports[0]), 'utf8')).result);
      } catch (error) {
        reject(error);
      }
    });
  });
}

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

function scriptsByFile(entries) {
  const byFile = new Map();
  for (const item of entries) {
    if (!item.url.startsWith('file:')) continue;
    const file = fileURLToPath(item.url);
    if (!byFile.has(file)) byFile.set(file, []);
    byFile.get(file).push(item);
  }
  return byFile;
}

function sourceRanges(script, byFile) {
  // jsdom gives every inline script the page URL. Exact root length excludes the injected smoke script.
  const matches = (byFile.get(script.file) || []).filter(item => {
    const range = item.functions[0]?.ranges[0];
    return range?.startOffset === 0 && range.endOffset === script.source.length;
  });
  if (matches.length !== 1) {
    throw new Error('Expected one matching script range in ' + script.file + ', found ' + matches.length);
  }
  const [scriptBody, ...functions] = matches[0].functions;
  if (scriptBody.ranges[0].count <= 0) throw new Error('Script body was not executed: ' + script.file);
  const ranges = new Map();
  for (const fn of functions) {
    const range = fn.ranges[0];
    ranges.set(range.startOffset + ':' + range.endOffset, { name: fn.functionName, ...range });
  }
  return ranges;
}

function report(scripts, runs, browserMetadata) {
  const rows = [];
  const files = [];
  const unmatchedRanges = [];
  for (const script of scripts) {
    const file = path.relative(root, script.file).split(path.sep).join('/');
    const sourceRuns = script.inline ? runs.slice(0, scenarios.length) : runs;
    const spans = sourceRuns.map(run => sourceRanges(script, run.byFile));
    files.push({ file, inline: script.inline });
    for (const fn of sourceFunctions(script)) {
      const counts = spans.map(ranges => {
        const matches = [...new Set(fn.starts)].map(start => start + ':' + fn.end)
          .filter(key => ranges.has(key));
        if (matches.length > 1) throw new Error('Ambiguous function match at ' + file + ':' + fn.line);
        if (!matches.length) return null;
        const { count } = ranges.get(matches[0]);
        ranges.delete(matches[0]);
        return count;
      });
      rows.push({ file, line: fn.line, column: fn.column, name: fn.name, inline: script.inline, counts });
    }
    spans.forEach((ranges, index) => {
      for (const range of ranges.values()) unmatchedRanges.push({ file, run: sourceRuns[index].label, ...range });
    });
  }
  const scopes = [
    { name: 'externalJS', inline: false },
    { name: 'htmlInline', inline: true },
  ];
  const summary = Object.fromEntries(scopes.map(scope => {
    const functions = rows.filter(row => row.inline === scope.inline);
    const summarize = select => {
      const counts = functions.map(select);
      return {
        executed: counts.filter(count => count > 0).length,
        mapped: counts.filter(count => count !== null).length,
        sourceFunctions: counts.length,
      };
    };
    const subset = (start, end) => summarize(row => {
      const counts = row.counts.slice(start, end);
      return counts.some(count => count !== null) ? Math.max(...counts) : null;
    });
    const suiteIndexes = scope.inline ? scenarios : runs.map(run => run.label);
    const summary = {
      executedScriptBodies: files.filter(file => file.inline === scope.inline).length,
      ...Object.fromEntries(suiteIndexes.map((label, index) => [label, summarize(row => row.counts[index])])),
      union: subset(0, scenarios.length),
    };
    if (!scope.inline && browserMetadata.length) {
      summary.browserUnion = subset(scenarios.length);
      summary.smokeAndBrowserUnion = subset(0);
    }
    return [scope.name, summary];
  }));
  return {
    node: process.version,
    v8: process.versions.v8,
    scenarios,
    browser: browserMetadata,
    runs: runs.map(run => run.label),
    browserScope: 'CDP starts before every harness page navigates; cache disabled per target. External entry scripts only. HTML inline, generated handlers, and fixture scripts are outside browser metrics.',
    turnsPerScenario: 50,
    countDefinition: 'AST function entry with exactly matching V8 outer range; null means V8 emitted no matching function range.',
    summary,
    files,
    functions: rows,
    unmatchedRanges,
  };
}

async function main() {
  const flags = process.argv.slice(2);
  if (flags.length > 1 || flags.some(flag => !['--browser', '--browser-options'].includes(flag))) {
    throw new Error('Usage: node --expose-internals tests/measure-source-coverage.cjs [--browser|--browser-options]');
  }
  const scripts = readEntryScripts();
  const runs = [];
  for (const label of scenarios) runs.push({ label, byFile: scriptsByFile(await measureScenario(label)) });
  let browserMetadata = [];
  if (flags.length) {
    const { measureBrowser } = require('./browser-source-coverage.cjs');
    const browserRuns = await measureBrowser(scripts, output, flags.includes('--browser-options'));
    browserMetadata = browserRuns.map(({ label, browserVersion, pages }) => ({ label, browserVersion, pages }));
    runs.push(...browserRuns.map(({ label, entries }) => ({ label, byFile: scriptsByFile(entries) })));
  }
  const result = report(scripts, runs, browserMetadata);
  fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(result, null, 2) + '\n');
  const missed = result.functions.filter(row => !row.counts.some(count => count > 0));
  fs.writeFileSync(path.join(output, 'unhit.tsv'), [
    ['file', 'line', 'column', 'function', ...result.runs].join('\t'),
    ...missed.map(row => [row.file, row.line, row.column, row.name, ...result.runs.map((_, index) =>
      index >= row.counts.length ? 'not measured' : (row.counts[index] ?? 'unmapped')
    )].join('\t')),
  ].join('\n') + '\n');
  console.log(JSON.stringify(result.summary, null, 2));
  console.log('Reports: ' + output);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
