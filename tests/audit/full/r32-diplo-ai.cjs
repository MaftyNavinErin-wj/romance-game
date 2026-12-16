'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function main() {
  const { browser, page, consoleCollector } = await launchGame('r32-diplo-ai', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = 'wu';
      G.turn = 20;
      // Use the no-fog rules path so relative strength follows actual resources.
      G.fog = null;
      G.factions.wu.ethos.strategy = 0;
      const keys = other => [`${fid}-${other}`, `${other}-${fid}`];
      const read = other => keys(other).map(key => {
        const d = G.diplo[key];
        return [d.status, d.rel, d.suzerain ?? null, d._warDeclaredTurn ?? null, Boolean(d._betrayal)];
      });
      const isolate = (other, status, rel, attrs = {}) => {
        for (const candidate of getScenarioFactions()) {
          if (candidate === fid) continue;
          for (const key of keys(candidate)) G.diplo[key] = { status: 'neutral', rel: 50 };
          G[`_diploCD_${fid}_${candidate}`] = candidate === other ? 0 : 1;
          G[`_diploCD_${candidate}_${fid}`] = 0;
        }
        for (const key of keys(other)) G.diplo[key] = { status, rel, ...attrs };
      };
      const previous = { shu: G.factions.shu.res.gold, wei: G.factions.wei.res.gold };
      const stagedGold = 500 * 100 * powerIndex(fid);
      Math.random = () => 0;

      G.factions.shu.res.gold = stagedGold;
      isolate('shu', 'neutral', 62);
      aiDoDiplo(fid);
      const offered = { pending: _pendingVassalOffer, pair: read('shu'), cooldown: G._diploCD_wu_shu };
      _pendingVassalOffer = null;
      G.factions.shu.res.gold = previous.shu;

      G.factions.wei.res.gold = stagedGold;
      isolate('wei', 'neutral', 62);
      aiDoDiplo(fid);
      const submitted = { suzerain: getSuzerain(fid), pair: read('wei'), cooldowns: [G._diploCD_wu_wei, G._diploCD_wei_wu] };

      G.factions.wu.res.gold = 999;
      isolate('wei', 'enemy', 15);
      aiDoDiplo(fid);
      const unaffordable = { pair: read('wei'), gold: G.factions.wu.res.gold };
      G.factions.wu.res.gold = 1000;
      Math.random = () => 0.9999;
      aiDoDiplo(fid);
      const refused = { pair: read('wei'), gold: G.factions.wu.res.gold };
      G.factions.wu.res.gold = 1000;
      Math.random = () => 0;
      aiDoDiplo(fid);
      const accepted = { pair: read('wei'), gold: G.factions.wu.res.gold,
        turn: G.diplo['wu-wei']._peaceTurn, cooldowns: [G._diploCD_wu_wei, G._diploCD_wei_wu] };

      G.factions.wei.res.gold = previous.wei;
      isolate('wei', 'neutral', 25, { _brokenAllyTurn: G.turn - 6, _peaceTurn: G.turn - 3 });
      G.feuds = { 'wu-wei': {} };
      G.claims = {};
      G.reputation.wu = 90;
      aiDoDiplo(fid);
      const prep = { claim: G.claims['wu-wei'], pair: read('wei') };
      // Copy the preparatory state before the normal turn hook advances it.
      if (prep.claim) prep.claim = { ...prep.claim };
      processClaimPrep();
      processClaimPrep();
      aiDoDiplo(fid);
      const war = { pair: read('wei'), cooldown: G._diploCD_wu_wei, reputation: G.reputation.wu,
        claim: G.claims['wu-wei'] ?? null, strength: G._warClaimStrength['wu-wei'] };
      return { offered, submitted, unaffordable, refused, accepted, prep, war, turn: G.turn };
    });
    const pair = (status, relation, suzerain = null, turn = null, betrayal = false) =>
      Array.from({ length: 2 }, () => [status, relation, suzerain, turn, betrayal]);
    const { turn } = result;
    assert.deepEqual(result.offered, {
      pending: { vassal: 'wu', suzerain: 'shu', type: 'aiSubmit' }, pair: pair('neutral', 62), cooldown: 0,
    });
    assert.deepEqual(result.submitted, { suzerain: 'wei', pair: pair('vassal', 62, 'wei'), cooldowns: [10, 10] });
    assert.deepEqual(result.unaffordable, { pair: pair('enemy', 15), gold: 999 });
    assert.deepEqual(result.refused, { pair: pair('enemy', 18), gold: 700 });
    assert.deepEqual(result.accepted, { pair: pair('neutral', 45), gold: 0, turn, cooldowns: [15, 15] });
    assert.deepEqual(result.prep, {
      claim: { type: 'blood_feud', prepTurns: 0, ready: false, readyTurn: null }, pair: pair('neutral', 25),
    });
    assert.deepEqual(result.war, {
      pair: pair('enemy', 10, null, turn, true), cooldown: 15, reputation: 55, claim: null, strength: 'medium',
    });
    consoleCollector.assertClean();
    console.log('PASS r32-diplo-ai: vassal offer and settlement, peace negotiation, claim preparation and declaration');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
