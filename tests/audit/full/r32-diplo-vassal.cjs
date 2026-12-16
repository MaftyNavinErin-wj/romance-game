'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function main() {
  const { browser, page, consoleCollector } = await launchGame('r32-diplo-vassal', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    page.setDefaultTimeout(5000);
    await start214ShuDirect(page);
    await page.evaluate(() => {
      window.stageVassalPair = (a, b, status, rel, suzerain) => {
        for (const key of [`${a}-${b}`, `${b}-${a}`]) {
          G.diplo[key] = { status, rel, ...(suzerain ? { suzerain } : {}) };
        }
      };
      window.readVassalPair = (a, b) => [`${a}-${b}`, `${b}-${a}`].map(key => {
        const d = G.diplo[key];
        return [d.status, d.rel, d.suzerain ?? null];
      });
      stageVassalPair('shu', 'wei', 'neutral', 60);
      G.factions.wei.res.gold = 1500 * powerIndex('shu');
      Math.random = () => 0.9999;
      switchTab('dip');
    });
    const submit = page.locator(`button[onclick="diploSubmitVassal('shu', 'wei')"]`);
    const independence = page.locator(`button[onclick="requestVassalIndependence('wei')"]`);
    const snapshot = () => page.evaluate(() => ({
      pair: readVassalPair('shu', 'wei'),
      suzerain: getSuzerain('shu'),
      acted: Boolean(G._diploActed_shu),
      cooldown: (G._vassalIndepCD_shu ?? G.turn) - G.turn,
    }));
    const pair = (status, rel, suzerain = null) => Array.from({ length: 2 }, () => [status, rel, suzerain]);

    await submit.click();
    assert.deepEqual(await snapshot(), { pair: pair('neutral', 55), suzerain: null, acted: true, cooldown: 0 });
    assert.equal(await submit.count(), 0);

    await page.evaluate(() => {
      delete G._diploActed_shu;
      stageVassalPair('shu', 'wu', 'ally', 75);
      stageVassalPair('wei', 'wu', 'neutral', 60);
      Math.random = () => 0;
      renderRight();
    });
    await submit.click();
    assert.deepEqual(await snapshot(), { pair: pair('vassal', 65, 'wei'), suzerain: 'wei', acted: true, cooldown: 0 });
    assert.deepEqual(await page.evaluate(() => readVassalPair('shu', 'wu')), pair('neutral', 75));
    assert.equal(await independence.count(), 0);

    // The normal button blocks a second diplomatic action and an active cooldown.
    // Check that calling the registered action also leaves both states intact.
    const acted = await snapshot();
    await page.evaluate(() => requestVassalIndependence('wei'));
    assert.deepEqual(await snapshot(), acted);
    await page.evaluate(() => {
      delete G._diploActed_shu;
      Math.random = () => 0.9999;
      renderRight();
    });
    await independence.click();
    assert.deepEqual(await snapshot(), { pair: pair('vassal', 57, 'wei'), suzerain: 'wei', acted: true, cooldown: 12 });
    await page.evaluate(() => {
      delete G._diploActed_shu;
      renderRight();
    });
    assert.equal(await independence.count(), 0);
    const cooling = await snapshot();
    await page.evaluate(() => requestVassalIndependence('wei'));
    assert.deepEqual(await snapshot(), cooling);
    await page.evaluate(() => {
      G.turn = G._vassalIndepCD_shu;
      Math.random = () => 0;
      renderRight();
    });
    await independence.click();
    assert.deepEqual(await snapshot(), { pair: pair('neutral', 52), suzerain: null, acted: true, cooldown: 12 });

    const nested = await page.evaluate(() => {
      const results = [];
      delete G._diploActed_shu;
      stageVassalPair('shu', 'wei', 'vassal', 60, 'wei');
      results.push(diploDemandVassal('shu', 'wu'), diploSubmitVassal('shu', 'wu'));
      stageVassalPair('shu', 'wei', 'neutral', 60);
      stageVassalPair('wu', 'wei', 'vassal', 60, 'wei');
      results.push(diploDemandVassal('shu', 'wu'), diploSubmitVassal('shu', 'wu'));
      return { results, unchanged: readVassalPair('shu', 'wu'), acted: Boolean(G._diploActed_shu) };
    });
    assert.deepEqual(nested, { results: [false, false, false, false], unchanged: pair('neutral', 75), acted: false });

    await page.evaluate(() => {
      stageVassalPair('wu', 'wei', 'neutral', 60);
      stageVassalPair('shu', 'wei', 'neutral', 60);
      G.factions.shu.res.gold = 1500 * powerIndex('wei');
      Math.random = () => 0.9999;
      renderRight();
    });
    const demand = page.locator(`button[onclick="diploDemandVassal('shu', 'wei')"]`);
    await demand.click();
    assert.deepEqual((await snapshot()).pair, pair('neutral', 45));
    assert.equal(await demand.count(), 0);
    await page.evaluate(() => {
      delete G._diploActed_shu;
      stageVassalPair('wei', 'wu', 'vassal', 60, 'wei');
      Math.random = () => 0;
      renderRight();
    });
    await demand.click();
    assert.deepEqual((await snapshot()).pair, pair('vassal', 50, 'shu'));
    assert.deepEqual(await page.evaluate(() => readVassalPair('wei', 'wu')), pair('neutral', 60));

    const release = page.locator(`button[onclick="playerReleaseVassal('shu', 'wei')"]`);
    await release.click();
    assert.deepEqual((await snapshot()).pair, pair('neutral', 55));

    const beforeAlign = await page.evaluate(() => {
      delete G._diploActed_shu;
      stageVassalPair('wei', 'wu', 'enemy', 15);
      stageVassalPair('shu', 'wu', 'neutral', 60);
      const keys = ['wei-wu', 'wu-wei'];
      G._warClaimStrength = Object.fromEntries(keys.map(key => [key, 'strong']));
      G._claimGentryHook = Object.fromEntries(keys.map(key => [key, 10]));
      renderRight();
      return { turn: G.turn, relation: getPeaceAgreementRelation('wei', 'wu') };
    });
    await demand.click();
    const peace = await page.evaluate(() => ({
      pair: readVassalPair('wei', 'wu'), turns: ['wei-wu', 'wu-wei'].map(key => G.diplo[key]._peaceTurn),
      cooldown: [G._diploCD_wei_wu, G._diploCD_wu_wei], claims: G._warClaimStrength, hooks: G._claimGentryHook,
    }));
    assert.deepEqual(peace, {
      pair: pair('neutral', beforeAlign.relation + 5), turns: [beforeAlign.turn, beforeAlign.turn],
      cooldown: [15, 15], claims: {}, hooks: {},
    });

    await release.click();
    await page.evaluate(() => {
      delete G._diploActed_shu;
      stageVassalPair('wei', 'wu', 'neutral', 60);
      stageVassalPair('shu', 'wu', 'enemy', 15);
      renderRight();
    });
    await demand.click();
    assert.deepEqual(await page.evaluate(() => readVassalPair('wei', 'wu')), pair('enemy', 50));
    assert.deepEqual(await page.evaluate(() => ['wei-wu', 'wu-wei'].map(key => G.diplo[key]._warDeclaredTurn)),
      [beforeAlign.turn, beforeAlign.turn]);
    consoleCollector.assertClean();
    console.log('PASS r32-diplo-vassal: submit, demand, third-party alliance/vassal cleanup and wartime alignment, release, independence');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
