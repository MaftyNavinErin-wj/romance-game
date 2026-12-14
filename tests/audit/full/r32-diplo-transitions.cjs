'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function main() {
  const { browser, page, consoleCollector } = await launchGame('r32-diplo-transitions', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    page.setDefaultTimeout(5000);
    await start214ShuDirect(page);
    await page.evaluate(() => {
      window.stageDiploPair = (a, b, status, rel, attributes = {}) => {
        for (const key of [`${a}-${b}`, `${b}-${a}`]) G.diplo[key] = { status, rel, ...attributes };
      };
      window.readDiploPair = (a, b) => [`${a}-${b}`, `${b}-${a}`].map(key => {
        const d = G.diplo[key];
        return { status: d.status, rel: d.rel, broken: d._brokenAllyTurn ?? null,
          declared: d._warDeclaredTurn ?? null, betrayed: Boolean(d._betrayal) };
      });
      stageDiploPair('shu', 'wei', 'neutral', 75);
      G.factions.shu.res.gold = 500;
      Math.random = () => 0.9999;
      switchTab('dip');
    });
    const ally = page.locator(`button[onclick="diploAlly('wei')"]`);
    const readPrimary = () => page.evaluate(() => {
      const pairs = readDiploPair('shu', 'wei');
      return { status: pairs.map(d => d.status), relation: pairs.map(d => d.rel), gold: G.factions.shu.res.gold };
    });

    await ally.click();
    assert.deepEqual(await readPrimary(), { status: ['neutral', 'neutral'], relation: [77, 77], gold: 0 });
    await page.evaluate(() => {
      stageDiploPair('shu', 'wei', 'neutral', 75);
      G.factions.shu.res.gold = 500;
      G.reputation.shu = 90;
      Math.random = () => 0;
      renderRight();
    });
    await ally.click();
    assert.deepEqual(await readPrimary(), { status: ['ally', 'ally'], relation: [75, 75], gold: 0 });

    // Stage the start of the next diplomacy turn without running unrelated AI.
    await page.evaluate(() => {
      G.turn++;
      delete G.diplo['shu-wei']._actedThisTurn;
      renderRight();
    });
    const breakAlliance = page.locator(`button[onclick="diploBreakAlliance('wei')"]`);
    await breakAlliance.click();
    assert.deepEqual(await readPrimary(), { status: ['neutral', 'neutral'], relation: [55, 55], gold: 0 });
    const blocked = await page.evaluate(() => {
      const before = readDiploPair('shu', 'wei');
      diploWar('wei');
      return { before, after: readDiploPair('shu', 'wei') };
    });
    assert.deepEqual(blocked.before, blocked.after);

    // A recent truce and a six-turn-old broken alliance each carry a penalty.
    // The ready casus belli is supplied by the normal claim preparation action.
    const beforeWar = await page.evaluate(() => {
      G.turn += 6;
      delete G.diplo['shu-wei']._actedThisTurn;
      for (const key of ['shu-wei', 'wei-shu']) G.diplo[key]._peaceTurn = G.turn - 3;
      G.feuds = { 'shu-wei': {} };
      startClaimPrepUI('wei', 'blood_feud');
      processClaimPrep();
      processClaimPrep();
      stageDiploPair('shu', 'wu', 'ally', 75);
      stageDiploPair('wei', 'wu', 'neutral', 40);
      renderRight();
      return { turn: G.turn, rep: G.reputation.shu, claim: getReadyClaim('shu', 'wei')?.type };
    });
    assert.equal(beforeWar.claim, 'blood_feud');
    await page.locator(`button[onclick="diploWar('wei','blood_feud')"]`).click();
    const afterWar = await page.evaluate(() => ({
      pair: readDiploPair('shu', 'wei'), ally: readDiploPair('wu', 'wei'),
      reputation: G.reputation.shu, cooldowns: [G._diploCD_shu_wei, G._diploCD_wei_shu],
      claim: G.claims['shu-wei'] ?? null, strength: G._warClaimStrength['shu-wei'],
      hook: G._claimGentryHook['shu-wei'],
    }));
    const { turn, rep } = beforeWar;
    const both = value => [value, value];
    assert.deepEqual(afterWar, {
      pair: both({ status: 'enemy', rel: 40, broken: turn - 6, declared: turn, betrayed: true }),
      ally: both({ status: 'enemy', rel: 25, broken: null, declared: turn, betrayed: false }),
      reputation: rep - 35, cooldowns: [15, 15], claim: null, strength: 'medium', hook: 0,
    });

    const automatic = await page.evaluate(() => {
      for (const a of getScenarioFactions()) for (const b of getScenarioFactions()) {
        if (a < b) stageDiploPair(a, b, 'neutral', 30);
      }
      for (const fid of getScenarioFactions()) G.factions[fid].ethos = { strategy: 50, mandate: 50 };
      stageDiploPair('shu', 'wei', 'neutral', 80);
      checkDiplo();
      const formed = readDiploPair('shu', 'wei');
      stageDiploPair('shu', 'wei', 'ally', 29);
      checkDiplo();
      const broke = readDiploPair('shu', 'wei');
      stageDiploPair('wei', 'wu', 'neutral', 10);
      checkDiplo();
      const transitions = [formed, broke, readDiploPair('wei', 'wu')];
      const cooldowns = [G._diploCD_wei_wu, G._diploCD_wu_wei];
      stageDiploPair('shu', 'wei', 'vassal', 19, { suzerain: 'wei' });
      checkDiplo();
      const lowVassal = readDiploPair('shu', 'wei');
      const suzerain = getSuzerain('shu');
      stageDiploPair('shu', 'wei', 'vassal', 55, { suzerain: 'wei' });
      checkDiplo();
      return { transitions, cooldowns, turn: G.turn, suzerain,
        lowVassal, highVassal: readDiploPair('shu', 'wei') };
    });
    assert.deepEqual(automatic.transitions.map(pair => pair.map(d => d.status)), [both('ally'), both('neutral'), both('enemy')]);
    assert.deepEqual(automatic.transitions[2].map(d => d.declared), both(automatic.turn));
    assert.deepEqual(automatic.cooldowns, [15, 15]);
    assert.deepEqual(automatic.lowVassal.map(d => d.status), both('neutral'));
    assert.equal(automatic.suzerain, null);
    assert.deepEqual(automatic.highVassal.map(d => d.status), both('vassal'));
    assert.ok(automatic.highVassal.every(d => d.rel < 55 && d.rel > 54));
    consoleCollector.assertClean();
    console.log('PASS r32-diplo-transitions: alliance, breaking alliance, claim-backed war, automatic diplomacy and vassal breakaway');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
