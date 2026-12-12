'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r12-ai-war-peace');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    page.setDefaultTimeout(6000);
    await start214ShuViaClicks(page);
    const claims = await page.evaluate(() => {
      const issuer = 'wu', defender = 'wei', key = 'wu-wei', reverse = 'wei-wu';
      const pair = (a, b, status, rel) => {
        for (const k of [a + '-' + b, b + '-' + a]) G.diplo[k] = { status, rel };
      };
      const state = () => ({
        relations: [G.diplo[key], G.diplo[reverse]].map(d => [d.status, d.rel, d._warDeclaredTurn ?? null]),
        claim: G.claims[key] ? { ...G.claims[key] } : null,
        strength: G._warClaimStrength?.[key] ?? null,
        hook: G._claimGentryHook?.[key] ?? null,
        cooldown: G._diploCD_wu_wei ?? null,
      });
      pair(issuer, defender, 'neutral', 31);
      G._diploCD_wu_shu = G._diploCD_wu_nanman = 99;
      G._diploCD_wu_wei = 1;
      G.feuds = {};
      const founder = G.generals[issuer].find(g => seniority(g.name, issuer) === 'founding');
      G.turn = 100;
      checkBloodFeud(founder.name, issuer, issuer);
      checkBloodFeud(founder.name, issuer, 'rebel');
      const invalid = Object.keys(G.feuds);
      checkBloodFeud(founder.name, issuer, defender);
      const feudTurn = G.feuds[key]?.turn;
      Math.random = () => 0;
      aiDoDiplo(issuer);
      const cooldown = state();
      aiDoDiplo(issuer);
      const aboveThreshold = state();
      pair(issuer, defender, 'neutral', 30);
      aiDoDiplo(issuer);
      const preparing = state();
      G.turn++;
      processClaimPrep();
      const halfReady = state();
      G.turn++;
      processClaimPrep();
      const ready = state();
      G.turn = G.claims[key].readyTurn + 12;
      processClaimPrep();
      const lastReady = state();
      G.turn++;
      processClaimPrep();
      const expired = state();
      // Opening another preparation before a declaration widens the 30-point
      // neutral relationship threshold once that preparation is ready.
      aiDoDiplo(issuer);
      processClaimPrep();
      processClaimPrep();
      pair(issuer, defender, 'neutral', 45);
      aiDoDiplo(issuer);
      const declared = state();
      G.turn = 159;
      processFeudDecay();
      const beforeExpiry = Object.keys(G.feuds);
      G.turn = 160;
      processFeudDecay();
      const atExpiry = Object.keys(G.feuds);
      const availableAfterExpiry = getAvailableClaims(issuer, defender).map(c => c.id);
      window.peaceFixture = { pair };
      return { key, invalid, feudTurn, cooldown, aboveThreshold, preparing, halfReady, ready, lastReady,
        expired, declared, beforeExpiry, atExpiry, availableAfterExpiry, warTurn: ready.claim.readyTurn + 13 };
    });
    assert.deepEqual(claims.invalid, []);
    assert.equal(claims.feudTurn, 100);
    const undecided = { relations: [['neutral', 31, null], ['neutral', 31, null]], claim: null, strength: null, hook: null, cooldown: 0 };
    assert.deepEqual(claims.cooldown, undecided);
    assert.deepEqual(claims.aboveThreshold, undecided);
    assert.deepEqual(claims.preparing.claim, { type: 'blood_feud', prepTurns: 0, ready: false, readyTurn: null });
    assert.deepEqual(claims.halfReady.claim, { type: 'blood_feud', prepTurns: 1, ready: false, readyTurn: null });
    assert.deepEqual(claims.ready.claim, { type: 'blood_feud', prepTurns: 2, ready: true, readyTurn: 102 });
    assert.deepEqual(claims.lastReady, claims.ready);
    assert.equal(claims.expired.claim, null);
    assert.deepEqual(claims.declared, {
      relations: [['enemy', 30, claims.warTurn], ['enemy', 30, claims.warTurn]],
      claim: null, strength: 'medium', hook: 0, cooldown: 15,
    });
    assert.deepEqual(claims.beforeExpiry, [claims.key]);
    assert.deepEqual(claims.atExpiry, []);
    assert.equal(claims.availableAfterExpiry.includes('blood_feud'), false);
    console.log('PASS built-in AI blood feud preparation, declaration and expiry', JSON.stringify(claims));

    const cities = await page.evaluate(() => {
      const fid = 'nanman';
      const { pair } = window.peaceFixture;
      const own = Object.values(G.cities).find(c => c.fac === fid);
      const playerCities = Object.values(G.cities).filter(c => c.fac === G.playerFac);
      const [shuCity, contested] = playerCities;
      const army = (fac, spawn, target, turns) => {
        const genName = G.generals[fac].find(g => g.role !== 'ruler').name;
        const unit = createUnit({ fac, spawnCityId: spawn.id,
          squads: [{ genName, type: 'archer', troops: 500, maxTroops: 500, morale: 60 }] });
        Object.assign(unit, { status: 'siege', siegeTarget: target.id, _siegeTurnCount: turns });
        if (!G.units.includes(unit)) G.units.push(unit);
        return unit;
      };
      const nanmanUnit = army(fid, own, shuCity, 3);
      const shuUnit = army(G.playerFac, shuCity, own, 2);
      const wuUnit = army('wu', Object.values(G.cities).find(c => c.fac === 'wu'), contested, 4);
      own.siegeDecay = shuCity.siegeDecay = contested.siegeDecay = 3;
      pair(fid, G.playerFac, 'enemy', 10);
      pair('wu', G.playerFac, 'enemy', 10);
      G._warClaimStrength = { 'nanman-shu': 'weak', 'shu-nanman': 'medium', 'wu-shu': 'weak' };
      G._claimGentryHook = { 'nanman-shu': -10, 'shu-nanman': 0, 'wu-shu': -10 };
      G.factions.shu.res.gold = 100000000;
      G.factions.wu.res.gold = 1000;
      for (const side of ['nanman', 'wu']) for (const other of ['nanman', 'wu', 'wei'])
        if (side !== other) G[`_diploCD_${side}_${other}`] = 100;
      G._diploCD_nanman_shu = G._diploCD_wu_shu = 0;
      _pendingPeaceOffer = null;
      Object.assign(window.peaceFixture, { units: [nanmanUnit, shuUnit, wuUnit], cities: [shuCity, own, contested] });
      return [shuCity.id, own.id, contested.id];
    });
    const offer = (gold, roll, issuer = 'nanman') => page.evaluate(({ gold, roll, issuer }) => {
      G.factions[issuer].res.gold = gold;
      Math.random = () => roll;
      // Exercise the dispatcher with the AI's existing no-fog fallback.
      const fog = G.fog[issuer];
      delete G.fog[issuer];
      try { aiDoDiplo(issuer); } finally { G.fog[issuer] = fog; }
    }, { gold, roll, issuer });
    const peaceState = () => page.evaluate(() => {
      const { units, cities } = window.peaceFixture;
      return {
        turn: G.turn, gold: G.factions.nanman.res.gold, competingGold: G.factions.wu.res.gold,
        pending: _pendingPeaceOffer, active: _activePeaceOffer,
        relations: ['nanman-shu', 'shu-nanman', 'wu-shu'].map(key => {
          const d = G.diplo[key];
          return [d.status, d.rel, d._peaceTurn ?? null, G._warClaimStrength[key] ?? null, G._claimGentryHook[key] ?? null];
        }),
        cds: [G._diploCD_nanman_shu, G._diploCD_shu_nanman ?? null],
        sieges: units.map(u => [u.status, u.siegeTarget, u._siegeTurnCount]),
        decays: cities.map(city => city.siegeDecay),
      };
    });
    const showOffer = () => page.evaluate(() => {
      const data = _pendingPeaceOffer;
      _pendingPeaceOffer = null;
      showDiploSueForPeace(data);
    });
    await offer(999, 0);
    const insufficient = await peaceState();
    assert.equal(insufficient.gold, 999);
    assert.equal(insufficient.pending, null);
    assert.deepEqual(insufficient.relations, [
      ['enemy', 10, null, 'weak', -10], ['enemy', 10, null, 'medium', 0], ['enemy', 10, null, 'weak', -10],
    ]);
    await offer(1000, 0.99);
    const failed = await peaceState();
    const failedRelations = insufficient.relations.map((values, i) => i < 2 ? [values[0], 13, ...values.slice(2)] : values);
    assert.deepEqual(failed, { ...insufficient, gold: 700, relations: failedRelations });

    await offer(1000, 0);
    const pending = await peaceState();
    assert.deepEqual(pending, { ...failed, gold: 0, pending: { from: 'nanman', to: 'shu' } });
    await offer(1000, 0, 'wu');
    assert.deepEqual(await peaceState(), pending);
    await showOffer();
    await page.evaluate(() => rejectPeaceOffer('wu'));
    assert.deepEqual(await peaceState(), { ...pending, pending: null, active: pending.pending });
    await page.locator('button[onclick="rejectPeaceOffer(\'nanman\')"]').click();
    const rejected = await peaceState();
    assert.deepEqual(rejected, { ...failed, relations: [
      ['enemy', 8, null, 'weak', -10], ['enemy', 8, null, 'medium', 0], ['enemy', 10, null, 'weak', -10],
    ] });

    await offer(1000, 0);
    await showOffer();
    await page.locator('button[onclick="acceptPeaceOffer(\'nanman\')"]').click();
    const peace = await peaceState();
    assert.deepEqual(peace, {
      ...rejected, gold: 0, cds: [15, 15],
      relations: [['neutral', 40, peace.turn, null, null], ['neutral', 40, peace.turn, null, null], rejected.relations[2]],
      sieges: [['halt', null, 0], ['halt', null, 0], ['siege', cities[2], 4]], decays: [0, 0, 3],
    });
    await page.evaluate(() => acceptPeaceOffer('nanman'));
    assert.deepEqual(await peaceState(), peace);
    assert.deepEqual(errors, []);
    console.log('PASS built-in AI peace affordability, competing offer, rejection and bilateral siege cleanup', JSON.stringify({ failed, pending, rejected, peace }));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
