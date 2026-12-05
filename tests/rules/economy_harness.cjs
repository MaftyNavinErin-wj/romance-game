'use strict';

const path = require('node:path');
const { JSDOM, ResourceLoader, VirtualConsole } = require('jsdom');

const game = path.resolve(__dirname, '../../project_romance_v181.html');

class LocalResources extends ResourceLoader {
  fetch(url, options) {
    return new URL(url).protocol === 'file:' ? super.fetch(url, options) : null;
  }
}

function seedRandom() {
  let seed = 0x5eed1234;
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

async function boot(faction, scenario) {
  const errors = [];
  const console = new VirtualConsole();
  console.on('jsdomError', error => {
    if (error.type !== 'not implemented') errors.push(error.message);
  });
  const dom = await JSDOM.fromFile(game, {
    resources: new LocalResources(),
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole: console,
    beforeParse(window) {
      window.__SMOKE_TEST__ = true;
      window.Math.random = seedRandom();
    },
  });
  const window = dom.window;
  try {
    if (window.document.readyState !== 'complete') {
      await new Promise(resolve => window.addEventListener('load', resolve, { once: true }));
    }
    window.startAs(faction, scenario);
    return { window, errors, state: window.eval('G') };
  } catch (error) {
    window.close();
    throw error;
  }
}

module.exports = { boot };
