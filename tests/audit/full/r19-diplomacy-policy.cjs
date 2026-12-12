'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r19-diplomacy-policy');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await start214ShuViaClicks(page);
    const result = await page.evaluate(() => {
      const run = (fid, actions) => {
        const { executed, skipped, errors } = executeClaudeActions(fid, actions);
        return { executed, skipped, caught: errors.filter(error => error.startsWith('ERR:')) };
      };
      const fid = 'wei';
      const city = G.cities.xuchang;
      const faction = G.factions[fid];
      const originalQueue = city.buildQueue;
      const low = CORVEE[0], high = CORVEE.at(-1), mild = TAX[0], heavy = TAX.at(-1);
      city.prefect = null;
      faction.taxId = mild.id;
      faction.corveeId = low.id;
      const state = () => {
        city.buildQueue = [];
        city.morale = 50;
        processMorale(city);
        const idleMorale = city.morale;
        city.buildQueue = [{ id: 'fixture' }];
        city.morale = 50;
        processMorale(city);
        return { tax: faction.taxId, corvee: faction.corveeId, idleMorale, buildMorale: city.morale };
      };
      const policyBefore = state();
      const invalid = run(fid, [
        { type: 'set_tax' }, { type: 'set_tax', level: 'toString' }, { type: 'set_tax', level: [mild.id] },
        { type: 'set_corvee' }, { type: 'set_corvee', level: 'constructor' }, { type: 'set_corvee', level: [low.id] },
        { type: 'scheme_rumor' }, { type: 'scheme_rumor', target: 'not-a-faction' },
      ]);
      const afterInvalid = state();
      const legal = run(fid, [{ type: 'set_tax', level: heavy.id }, { type: 'set_corvee', level: high.id }]);
      const policyAfter = state();
      city.buildQueue = originalQueue;

      const targets = Object.values(G.cities).filter(c => c.fac === 'wu').sort((a, b) => b.pop - a.pop);
      const [big, small] = targets;
      const rumor = (actor, target, targetCity) => {
        const fac = G.factions[actor];
        fac.res.gold = 600;
        G.strategyCD[actor].rumor = 0;
        G._factionSchemeCount = {};
        for (const c of [big, small, city]) c.morale = 60;
        Math.random = () => 0;
        const result = actor === G.playerFac
          ? stratRumor(target, targetCity)
          : run(actor, [{ type: 'scheme_rumor', target, city: targetCity }]);
        return { result, morale: [big.morale, small.morale, city.morale], gold: fac.res.gold,
          cd: G.strategyCD[actor].rumor, uses: G._factionSchemeCount[actor] ?? 0 };
      };
      const rumors = [undefined, 'invalid-city', small.id, city.id].map(id => rumor('wei', 'wu', id));
      const playerFallback = rumor('shu', 'wu', undefined);

      G.claims = {};
      G.feuds = { 'wei-shu': { turn: G.turn } };
      G.cityHistory = {};
      for (const key of ['wei-shu', 'shu-wei', 'wei-wu', 'wu-wei']) G.diplo[key] = { status: 'neutral', rel: 30 };
      G.facIdentity.wei.type = 'emperor_holder';
      G.facIdentity.shu.type = 'han_royal';
      const start = (target, claim_type) => run('wei', [{ type: 'start_claim', target, claim_type }]);
      const first = start('wu', 'imperial_decree');
      const firstKeys = Object.keys(G.claims);
      const second = start('shu', 'blood_feud');
      const secondClaims = structuredClone(G.claims);
      const badClaim = start('wu', 'blood_feud');
      const afterBadClaim = structuredClone(G.claims);
      const loyal = Object.values(G.generals).flat().filter(g => (getGenMeta(g.name).values || []).includes('汉室死忠'));
      const ruler = G.generals.wei.find(g => g.role === 'ruler');
      G.generals.wei = [ruler, ...loyal.filter(g => g !== ruler)];
      G._diploCD_wei_wu = G._diploCD_wei_nanman = 10;
      G._diploCD_wei_shu = 0;
      G.reputation.wei = 80;
      G._warClaimStrength = {};
      G._claimGentryHook = {};
      Math.random = () => 0;
      const choices = getAvailableClaims('wei', 'shu').map(c => c.id);
      aiDoDiplo('wei');
      const substituted = {
        strength: G._warClaimStrength['wei-shu'], hook: G._claimGentryHook['wei-shu'],
        sides: ['wei-shu', 'shu-wei'].map(key => [G.diplo[key].status, G.diplo[key].rel]),
        claim: G.claims['wei-shu'] ?? null, reputation: G.reputation.wei,
      };
      return { invalid, legal, policyBefore, afterInvalid, policyAfter, taxDelta: heavy.moraleMod - mild.moraleMod,
        workDelta: high.moralePen - low.moralePen, rumors, playerFallback, first, firstKeys, second, secondClaims,
        badClaim, afterBadClaim, choices, loyalCount: loyal.length, substituted, turn: G.turn };
    });
    assert.deepEqual(result.invalid, { executed: 0, skipped: 8, caught: [] });
    assert.deepEqual(result.policyBefore, result.afterInvalid);
    assert.deepEqual(result.legal, { executed: 2, skipped: 0, caught: [] });
    for (const field of ['tax', 'corvee']) assert.notEqual(result.policyBefore[field], result.policyAfter[field]);
    assert.ok(Math.abs(result.policyAfter.idleMorale - result.policyBefore.idleMorale - result.taxDelta) < 1e-9);
    assert.ok(Math.abs(result.policyAfter.buildMorale - result.policyBefore.buildMorale - result.taxDelta - result.workDelta) < 1e-9);
    assert.deepEqual(result.rumors.map(r => r.morale), [[40, 60, 60], [40, 60, 60], [60, 40, 60], [40, 60, 60]]);
    for (const rumor of result.rumors) {
      assert.deepEqual(rumor.result, { executed: 1, skipped: 0, caught: [] });
      assert.deepEqual([rumor.gold, rumor.cd, rumor.uses], [0, 6, 1]);
    }
    assert.deepEqual(result.playerFallback, { result: undefined, morale: [40, 60, 60], gold: 0, cd: 6, uses: 1 });
    assert.deepEqual(result.first, { executed: 1, skipped: 0, caught: [] });
    assert.deepEqual(result.firstKeys, ['wei-wu']);
    assert.deepEqual(result.second, result.first);
    assert.deepEqual(result.secondClaims, { 'wei-shu': { type: 'blood_feud', prepTurns: 0, ready: false, readyTurn: null } });
    assert.deepEqual(result.badClaim, { executed: 0, skipped: 1, caught: [] });
    assert.deepEqual(result.afterBadClaim, result.secondClaims);
    assert.ok(result.loyalCount > 0 && result.choices.includes('imperial_decree') && result.choices.includes('blood_feud'), JSON.stringify(result));
    assert.deepEqual(result.substituted, {
      strength: 'medium', hook: 0, sides: [['enemy', 15], ['enemy', 15]], claim: null, reputation: 80,
    });
    console.log('PASS AI policy, rumor ownership and claim precedence', JSON.stringify(result));
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
