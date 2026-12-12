'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function evaluateEmperor(page, fixture) {
  return page.evaluate(({ type, mandate, mine, rival, roll }) => {
    const fid = 'wei';
    setFactionIdentity(fid, 'type', type);
    G.turn = 24;
    G.reputation[fid] = 40;
    G.factions[fid].ethos.mandate = mandate;
    G.genPost = {};
    Object.values(G.cities).forEach((city, i) => {
      city.fac = i < mine ? fid : i < mine + rival ? 'shu' : 'rebel';
    });
    let rolls = 0;
    const random = Math.random;
    Math.random = () => {
      rolls++;
      return roll;
    };
    const ready = canEnthrone(fid);
    try {
      aiConsiderEnthrone(fid);
    } finally {
      Math.random = random;
    }
    return { ready, rolls, type: getFactionIdentity(fid).type, reputation: G.reputation[fid], mandate: G.factions[fid].ethos.mandate };
  }, fixture);
}

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r15-ai-enthronement', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    const cases = [
      { type: 'warlord', mandate: 29, mine: 10, rival: 9, roll: 0, result: 'block' },
      { type: 'warlord', mandate: 30, mine: 10, rival: 10, roll: 0, result: 'block' },
      { type: 'warlord', mandate: 30, mine: 10, rival: 9, roll: 0.8, result: 'fail' },
      { type: 'warlord', mandate: 30, mine: 10, rival: 9, roll: 0.799, result: 'pass' },
      { type: 'emperor_holder', mandate: 59, mine: 10, rival: 11, roll: 0, result: 'block' },
      { type: 'emperor_holder', mandate: 60, mine: 10, rival: 12, roll: 0, result: 'block' },
      { type: 'emperor_holder', mandate: 60, mine: 10, rival: 11, roll: 0.75, result: 'fail' },
      { type: 'emperor_holder', mandate: 60, mine: 10, rival: 11, roll: 0.749, result: 'pass' },
      { type: 'han_royal', mandate: 30, mine: 10, rival: 9, roll: 0.4, result: 'fail' },
      { type: 'han_royal', mandate: 60, mine: 10, rival: 11, roll: 0.549, result: 'pass' },
      { type: 'warlord', mandate: 90, mine: 10, rival: 11, roll: 0.95, result: 'fail' },
      { type: 'warlord', mandate: 90, mine: 10, rival: 11, roll: 0.949, result: 'pass' },
    ];
    for (const fixture of cases) {
      await start214ShuDirect(page);
      const state = await evaluateEmperor(page, fixture);
      const pass = fixture.result === 'pass';
      assert.deepEqual(state, {
        ready: true, rolls: fixture.result === 'block' ? 0 : 1,
        type: pass ? 'emperor' : fixture.type, reputation: pass ? 50 : 40,
        mandate: pass ? Math.min(100, fixture.mandate + 28) : fixture.mandate,
      }, JSON.stringify(fixture));
      console.log(JSON.stringify({ ...fixture, state }));
      await page.reload();
    }
    consoleCollector.assertClean();
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
