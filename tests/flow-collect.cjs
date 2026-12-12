'use strict';

// Preloaded only for the instrumented test copy, including its Node subprocesses.
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { chromium } = require('playwright-core');
const contexts = new Set();
const merged = new Uint8Array(Number(process.env.PR_FLOW_SIZE));

function record(hits) {
  if (!hits) return;
  if (hits.length !== merged.length) throw new Error('Mismatched probe set');
  for (let i = 0; i < hits.length; i++) merged[i] |= hits[i];
}

// jsdom's fromFile() and direct constructors share this accessor.
const descriptor = Object.getOwnPropertyDescriptor(JSDOM.prototype, 'window');
Object.defineProperty(JSDOM.prototype, 'window', {
  ...descriptor,
  get() {
    const window = descriptor.get.call(this);
    if (window.__romHits) contexts.add(window.__romHits);
    return window;
  },
});
const launch = chromium.launch.bind(chromium);
chromium.launch = async (...args) => {
  const browser = await launch(...args);
  const newContext = browser.newContext.bind(browser);
  const pending = new Set();
  browser.newContext = async (...options) => {
    const context = await newContext(...options);
    await context.route('https://fonts.googleapis.com/**', route => route.fulfill({ contentType: 'text/css', body: '' }));
    const newPage = context.newPage.bind(context);
    const close = context.close.bind(context);
    const pages = new Set();
    context.newPage = async (...options) => {
      const page = await newPage(...options);
      const closePage = page.close.bind(page);
      const collect = async () => {
        if (page.isClosed()) return;
        const data = await page.evaluate(() => {
          if (!window.__romHits) return null;
          let binary = '';
          for (const byte of window.__romHits) binary += String.fromCharCode(byte);
          return btoa(binary);
        });
        if (data) record(Buffer.from(data, 'base64'));
      };
      const reload = page.reload.bind(page);
      page.reload = async (...args) => {
        await collect();
        return reload(...args);
      };
      const capture = async () => {
        if (!pages.delete(capture)) return;
        pending.delete(capture);
        await collect();
      };
      pages.add(capture);
      pending.add(capture);
      page.close = async (...args) => {
        try { await capture(); } finally { await closePage(...args); }
      };
      return page;
    };
    context.close = async (...args) => {
      try { for (const capture of pages) await capture(); } finally { await close(...args); }
    };
    return context;
  };
  const closeBrowser = browser.close.bind(browser);
  browser.close = async (...args) => {
    try { for (const capture of pending) await capture(); } finally { await closeBrowser(...args); }
  };
  return browser;
};

process.on('exit', () => {
  for (const hits of contexts) record(hits);
  if (merged.some(Boolean)) fs.writeFileSync(path.join(process.env.PR_FLOW_DIR, process.pid + '.hits'), merged);
});
