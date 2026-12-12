'use strict';

// This module is preloaded by coverage test processes and their Node children.
const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath } = require('node:url');

function coverageFile(url, root) {
  if (!url.startsWith('file:')) return null;
  const relative = path.relative(root, fileURLToPath(url)).split(path.sep).join('/');
  return relative === 'project_romance_v181.html' || /^src\/.+\.js$/.test(relative) ? relative : null;
}

function install(directory, root) {
  let modulePath;
  try {
    modulePath = require.resolve('playwright-core');
  } catch (error) {
    if (error.code === 'MODULE_NOT_FOUND') return;
    throw error;
  }
  const { chromium } = require(modulePath);
  const launch = chromium.launch.bind(chromium);
  let browserNumber = 0;
  let inlineSources;
  function readInlineSources() {
    const { JSDOM } = require('jsdom');
    const dom = new JSDOM(fs.readFileSync(path.join(root, 'project_romance_v181.html'), 'utf8'));
    try {
      return new Set([...dom.window.document.scripts]
        .filter(script => !script.hasAttribute('src')).map(script => script.textContent));
    } finally {
      dom.window.close();
    }
  }
  chromium.launch = async (...args) => {
    inlineSources ??= readInlineSources();
    const browser = await launch(...args);
    const number = ++browserNumber;
    const closeBrowser = browser.close.bind(browser);
    const newContext = browser.newContext.bind(browser);
    const captures = new Set();
    const files = new Map();
    let pages = 0;

    browser.newContext = async (...contextArgs) => {
      const context = await newContext(...contextArgs);
      // Use the page's local font fallbacks in offline coverage runs.
      await context.route(
        url => url.href === 'https://fonts.googleapis.com/css2?family=Noto+Serif+SC:wght@400;600;700;900&family=ZCOOL+XiaoWei&display=swap',
        route => route.fulfill({ contentType: 'text/css', body: '' })
      );
      const newPage = context.newPage.bind(context);
      const closeContext = context.close.bind(context);
      const contextCaptures = new Set();
      context.newPage = async (...pageArgs) => {
        const page = await newPage(...pageArgs);
        const session = await context.newCDPSession(page);
        await session.send('Network.enable');
        await session.send('Network.setCacheDisabled', { cacheDisabled: true });
        await session.send('Debugger.enable');
        await session.send('Profiler.enable');
        await session.send('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
        pages++;
        const collect = async () => {
          const { result } = await session.send('Profiler.takePreciseCoverage');
          for (const script of result) {
            const file = coverageFile(script.url, root);
            if (!file) continue;
            const body = script.functions[0]?.ranges[0];
            if (body?.startOffset !== 0) continue;
            if (file === 'project_romance_v181.html') {
              if (![...inlineSources].some(source => source.length === body.endOffset)) continue;
              const { scriptSource } = await session.send('Debugger.getScriptSource', { scriptId: script.scriptId });
              if (!inlineSources.has(scriptSource)) continue;
            }
            const key = file + ':' + body.endOffset;
            if (!files.has(key)) files.set(key, { file, functions: new Map() });
            const { functions } = files.get(key);
            for (const fn of script.functions) {
              const range = fn.ranges[0];
              const id = range.startOffset + ':' + range.endOffset;
              const previous = functions.get(id);
              functions.set(id, {
                functionName: fn.functionName,
                ranges: [{ ...range, count: range.count + (previous?.ranges[0].count ?? 0) }],
              });
            }
          }
        };
        // A reload discards the previous document's counters, even on the same page.
        const reload = page.reload.bind(page);
        page.reload = async (...args) => {
          await collect();
          return reload(...args);
        };
        const capture = async () => {
          if (!captures.delete(capture)) return;
          contextCaptures.delete(capture);
          await collect();
          await session.send('Profiler.stopPreciseCoverage');
          await session.detach();
        };
        captures.add(capture);
        contextCaptures.add(capture);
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
      context.close = async (...closeArgs) => {
        try {
          for (const capture of contextCaptures) await capture();
        } finally {
          await closeContext(...closeArgs);
        }
      };
      return context;
    };
    browser.close = async (...closeArgs) => {
      try {
        for (const capture of captures) await capture();
        const entries = [...files.values()].map(({ file, functions }) => ({
          file,
          functions: [...functions.values()].sort((a, b) =>
            a.ranges[0].startOffset - b.ranges[0].startOffset || b.ranges[0].endOffset - a.ranges[0].endOffset
          ),
        }));
        fs.writeFileSync(path.join(directory, 'browser-' + process.pid + '-' + number + '.json'),
          JSON.stringify({ browserVersion: browser.version(), pages, entries }));
      } finally {
        await closeBrowser(...closeArgs);
      }
    };
    return browser;
  };
}

if (process.env.PR_COVERAGE_RAW && process.env.PR_COVERAGE_ROOT) {
  install(process.env.PR_COVERAGE_RAW, process.env.PR_COVERAGE_ROOT);
}

module.exports = { coverageFile };
