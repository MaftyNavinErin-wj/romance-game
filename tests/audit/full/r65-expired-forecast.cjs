'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r65-expired-forecast', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const state = await page.evaluate(async () => {
      const fid = G.playerFac;
      const faction = G.factions[fid];
      const adviser = G.generals[fid].find(g => g.role !== 'ruler');
      const office = CIV_POSTS.tier2.find(p => p.buff.foodProd);
      G.genPost = {};
      G.genMerit[adviser.name] = 65;
      adviser.pol = 90;
      G.courtDecrees = [];
      G.turn = 9;
      G.units = [];
      runAI = async () => {};
      rollEventsV2 = () => {};

      // Hold the unrelated inputs to the two consecutive gold settlements constant.
      const cities = Object.values(G.cities).filter(city => city.fac === fid);
      for (const city of cities) city.garrison = 0;
      const recoverGarrison = processGarrisonRecovery;
      processGarrisonRecovery = city => { if (city.fac !== fid) recoverGarrison(city); };
      const produce = getCityProd;
      getCityProd = city => ({ ...produce(city), ...(city.fac === fid ? { gold: 500 } : {}) });
      const corruption = calcCityCorruption;
      calcCityCorruption = (city, count) => city.fac === fid ? 0 : corruption(city, count);
      faction.taxId = 'norm';

      openPostAppoint(office.name, fid);
      const row = document.querySelector(`#postModal [onclick^="appointGenPostWithPreview('${adviser.name}',"]`);
      if (!row) throw new Error('Missing appointment candidate');
      row.click();

      const generate = _generateCourtProposals;
      _generateCourtProposals = who => {
        if (who !== fid) return generate(who);
        const random = Math.random;
        Math.random = () => 0.3;
        try {
          return generate(who);
        } finally {
          Math.random = random;
        }
      };
      const settled = {};
      const settle = processFacEconomy;
      processFacEconomy = () => {
        const before = faction.res.gold;
        const buff = faction._postBuffs.goldProd;
        settle();
        settled[G.turn] = { net: faction.res.gold - before, buff };
      };
      await nextTurn();
      const payUnits = processUnitSalary;
      processUnitSalary = () => {
        const before = faction.res.gold;
        payUnits();
        settled[G.turn].net -= before - faction.res.gold;
      };
      const start = performance.now();
      while (!G.courtDecrees.some(d => d.fid === fid) && performance.now() - start < 2500) {
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      const decree = G.courtDecrees.find(d => d.fid === fid);
      if (!decree) throw new Error('Court decree did not pass');
      for (let turn = G.turn; turn < decree.expiresAt; turn++) await nextTurn();

      const selector = `.fc.${fid} .fc-netitem [onclick="showFacBreakdown(event,'gold','${fid}')"]`;
      const forecast = document.querySelector(selector)?.textContent;
      const expiry = { turn: G.turn, live: getCourtDecreeBuffs(fid).goldProd,
        cached: faction._postBuffs.goldProd, forecast };
      await nextTurn();
      return { key: decree.buffKey, effect: decree.effectVal, expiry,
        finalPayment: settled[expiry.turn], followingPayment: settled[expiry.turn + 1],
        followingPaymentText: fmtSigned(settled[expiry.turn + 1].net) + '/旬' };
    });
    assert.equal(state.key, 'goldProd');
    assert.equal(state.expiry.turn, 13);
    assert.equal(state.finalPayment.buff, state.effect);
    assert.equal(state.followingPayment.buff, 0);
    assert.ok(state.finalPayment.net > state.followingPayment.net);
    assert.equal(state.expiry.live, 0);
    assert.equal(state.expiry.forecast, state.followingPaymentText, JSON.stringify(state));
    assert.equal(state.expiry.cached, 0);
    consoleCollector.assertClean();
    console.log('PASS final decree payment and next-turn gold forecast');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
