'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r31-people-research-and-duty', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const state = await page.evaluate(() => {
      G.turn = 28;
      const idle = (g, fid) => g.role !== 'ruler' &&
        !G.units.some(unit => unit.fac === fid && unit.squads.some(sq => sq.genName === g.name)) &&
        !Object.values(G.cities).some(city => city.prefect === g.name);
      const fid = ['wei', 'wu', 'shu'].find(f => G.generals[f].some(g => idle(g, f) &&
        ['noble', 'magnate', 'foreign'].includes(GEN_TAGS[g.name]?.origin)));
      const fac = G.factions[fid];
      const host = G.generals[fid].find(g => idle(g, fid) && GEN_TAGS[g.name]?.origin === 'gentry');
      const neutral = G.generals[fid].find(g => idle(g, fid) &&
        ['noble', 'magnate', 'foreign'].includes(GEN_TAGS[g.name]?.origin));
      const city = Object.values(G.cities).find(c => c.fac === fid && !c.prefect);
      const originalHost = host.name;
      const officer = neutral.name;
      fac.res.gold = 5000;
      fac._tech.researched = new Set();
      fac._tech.current = null;
      G.genLoyalty[originalHost] = G.loyaltyAccum[originalHost] = 70;
      G.genLoyalty[officer] = 99;
      G.loyaltyAccum[officer] = 98.6;
      const issue = (type, general = null) => executeClaudeActions(fid,
        [{ type, general, ...(type === 'set_prefect' ? { city: city.id } : {}) }]).executed;
      const observe = () => ({
        city: city.prefect ?? null, strategist: fac.strategist ?? null, power: fac.ethos.power,
        loyalty: G.genLoyalty[officer], accumulated: G.loyaltyAccum[officer], gold: fac.res.gold,
        host: fac._tech.current?.genName ?? null,
      });
      const initial = observe();
      const started = startTechResearch(fid, 'civ1', originalHost);
      const during = observe();
      const blockedHost = issue('set_prefect', originalHost);
      const afterBlocked = observe();
      const named = issue('set_prefect', officer);
      const appointed = observe();
      const duplicate = issue('set_prefect', officer);
      while (fac._tech.current) {
        G.turn++;
        processTechResearch();
      }
      const completed = fac._tech.researched.has('civ1');
      const replacement = issue('set_prefect', originalHost);
      const replaced = observe();
      const hostLoyalty = G.genLoyalty[originalHost];
      G.turn++;
      const nominated = issue('set_strategist', officer);
      const advised = observe();
      const sameTurn = issue('set_strategist');
      G.turn++;
      const removed = issue('set_strategist');
      const final = observe();
      return { fid, officer, originalHost, initial, started, during, blockedHost, afterBlocked, named, appointed,
        duplicate, completed, replacement, replaced, hostLoyalty, nominated, advised, sameTurn, removed, final };
    });
    assert.notEqual(state.fid, 'shu', 'use the external faction research guard');
    assert.equal(state.started, true);
    assert.equal(state.during.host, state.originalHost);
    assert.equal(state.initial.gold - state.during.gold, 400);
    assert.equal(state.blockedHost, 0);
    assert.deepEqual(state.afterBlocked, state.during);
    assert.equal(state.named, 1);
    assert.equal(state.duplicate, 0);
    assert.deepEqual(state.appointed, { ...state.during, city: state.officer, loyalty: 100, accumulated: 100 });
    assert.equal(state.completed, true);
    assert.equal(state.replacement, 1);
    assert.deepEqual(state.replaced, { ...state.appointed, host: null, city: state.originalHost,
      loyalty: 97, accumulated: 97, power: state.appointed.power - 2 });
    assert.equal(state.hostLoyalty, 78);
    assert.deepEqual([state.nominated, state.sameTurn, state.removed], [1, 0, 1]);
    assert.deepEqual(state.advised, { ...state.replaced, strategist: state.officer, loyalty: 100, accumulated: 100 });
    assert.deepEqual(state.final, { ...state.advised, strategist: null, loyalty: 98, accumulated: 98 });
    consoleCollector.assertClean();
    console.log('PASS faction research blocks prefect appointment until completion and office changes preserve the loyalty and ethos ledgers');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
