'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { launchGame } = require('./visual_common');

function mergeCoverage(merged, scripts, names) {
  for (const script of scripts) {
    if (!names.has(script.url)) continue;
    if (!merged.has(script.url)) merged.set(script.url, new Map());
    const functions = merged.get(script.url);
    for (const fn of script.functions) {
      const { startOffset, endOffset, count } = fn.ranges[0];
      const key = startOffset + ':' + endOffset;
      const prior = functions.get(key);
      functions.set(key, {
        functionName: fn.functionName,
        ranges: [{ startOffset, endOffset, count: (prior?.ranges[0].count ?? 0) + count }],
      });
    }
  }
}

async function measureBrowser(scripts, output, includeOptions) {
  const names = new Set(scripts.filter(script => !script.inline).map(script => pathToFileURL(script.file).href));
  const cases = [
    ['browserStarts', require('./audit/full/start-roster.cjs').run],
    ['browserMatrix', require('./player_event_matrix').run],
  ];
  if (includeOptions) cases.push(['browserOptions', require('./audit/full/event-options.cjs').run]);
  const measured = [];
  for (const [label, run] of cases) {
    const merged = new Map();
    let browserVersion;
    let pages = 0;
    await run(testName => launchGame(testName, (context, browser) => {
      browserVersion = browser.version();
      const createPage = context.newPage.bind(context);
      const closeBrowser = browser.close.bind(browser);
      const activePages = new Set();
      context.newPage = async (...args) => {
        const page = await createPage(...args);
        const session = await context.newCDPSession(page);
        await session.send('Network.enable');
        await session.send('Network.setCacheDisabled', { cacheDisabled: true });
        await session.send('Profiler.enable');
        await session.send('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
        pages++;
        const capture = async () => {
          if (!activePages.delete(capture)) return;
          const { result } = await session.send('Profiler.takePreciseCoverage');
          mergeCoverage(merged, result, names);
          await session.send('Profiler.stopPreciseCoverage');
          await session.detach();
        };
        activePages.add(capture);
        const closePage = page.close.bind(page);
        page.close = async (...closeArgs) => {
          try {
            await capture();
          } finally {
            await closePage(...closeArgs);
          }
        };
        return page;
      };
      browser.close = async (...args) => {
        try {
          for (const capture of activePages) await capture();
        } finally {
          await closeBrowser(...args);
        }
      };
    }));
    const entries = [...merged].map(([url, functions]) => ({
      url,
      functions: [...functions.values()].sort((a, b) =>
        a.ranges[0].startOffset - b.ranges[0].startOffset || b.ranges[0].endOffset - a.ranges[0].endOffset
      ),
    }));
    const result = { label, browserVersion, pages, entries };
    fs.writeFileSync(path.join(output, label + '.json'), JSON.stringify(result) + '\n');
    measured.push(result);
  }
  return measured;
}

module.exports = { measureBrowser };
