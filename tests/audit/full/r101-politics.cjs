'use strict';

const assert = require('node:assert/strict');
const {launchGame} = require('../../visual_common');

async function run(launch = launchGame) {
  const {page, browser, consoleCollector} = await launch('r101-politics');
  try {
    await page.locator('#titleScreen .primary').click();
    await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
    await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();

    const court = await page.evaluate(() => {
      const fid = G.playerFac;
      const post = track => ALL_POSTS.find(p => p.tier === 2 && p.track === track).name;
      const [officer, minister, reserve] = G.generals[fid].filter(g => g.role !== 'ruler');
      const savedRandom = Math.random;
      Math.random = () => 0;
      try {
        G.genPost = {};
        const empty = _generateCourtProposals(fid).length;
        officer.com = 95;
        minister.pol = 90;
        G.genPost = {[officer.name]:post('mil'), [minister.name]:post('civ'), [reserve.name]:post('mil')};
        const proposals = _generateCourtProposals(fid);
        const adopted = proposals.findIndex(p => p.proposer.name === minister.name);
        const prior = getCourtDecreeBuffs(fid).foodProd;
        const oldTurn = G.turn;
        _applyCourtDecisions(fid, proposals, [adopted]);
        const applied = getCourtDecreeBuffs(fid).foodProd;
        G.turn = oldTurn + 3;
        const expiry = [getCourtDecreeBuffs(fid).foodProd, getCourtDecreeBuffs(fid, true).foodProd];
        _expireCourtDecrees();
        const expired = G.courtDecrees.length;
        G.turn = oldTurn;
        return {empty, proposals: proposals.map(p => [p.proposal.id, p.effectVal]),
          prior, applied, expiry, expired};
      } finally { Math.random = savedRandom; }
    });
    assert.equal(court.empty, 0);
    assert.deepEqual(court.proposals.map(p => p[0]), ['conscript','upkeep','farm']);
    assert.deepEqual(court.proposals[1], ['upkeep', -0.125]);
    assert.equal(court.prior, 0);
    assert.ok(Math.abs(court.applied - 0.14) < 1e-9);
    assert.deepEqual(court.expiry, [0,court.applied]);
    assert.equal(court.expired, 0);

    const diplomatic = await page.evaluate(() => {
      const fid = G.playerFac, other = 'shu';
      const pair = [G.diplo[fid + '-' + other], G.diplo[other + '-' + fid]];
      const offer = {from:other,to:fid};
      const source = G.factions[other];
      const start = source.res.gold;
      showDiploSueForPeace(offer);
      rejectPeaceOffer(other);
      rejectPeaceOffer(other);
      const refund = source.res.gold - start;
      showDiploSueForPeace(offer);
      delete G.factions[other]; // Simulate an offer whose sender is absent at callback time.
      const playerGold = G.factions[fid].res.gold;
      rejectPeaceOffer(other);
      const absent = [_activePeaceOffer === null, source.res.gold - start, G.factions[fid].res.gold - playerGold];
      G.factions[other] = source;
      const cd = '_vassalIndepCD_' + fid;
      const acted = '_diploActed_' + fid;
      const outcomes = [];
      const savedRandom = Math.random;
      try {
        for (const roll of [.999,0]) {
          pair.forEach(d => Object.assign(d,{status:'vassal',suzerain:other,rel:50}));
          delete G[cd];
          delete G[acted];
          Math.random = () => roll;
          requestVassalIndependence(other);
          const first = pair[0].rel;
          requestVassalIndependence(other);
          outcomes.push([pair.map(d => d.status), first, pair[0].rel, G[cd] - G.turn, G[acted]]);
        }
      } finally { Math.random = savedRandom; }
      return {refund,absent,outcomes};
    });
    assert.equal(diplomatic.refund,700);
    assert.deepEqual(diplomatic.absent,[true,700,0]);
    assert.deepEqual(diplomatic.outcomes,[
      [['vassal','vassal'],42,42,12,true],
      [['neutral','neutral'],45,45,12,true],
    ]);
    const clan = await page.evaluate(() => {
      const fid = G.playerFac;
      const [cityId, city] = Object.entries(G.cities).find(([,c]) =>
        c.fac === fid && c.counties?.some(county => county.type === 'clan_base'));
      const region = CITY_TO_STATE[cityId];
      const factionId = STATE_TO_GENTRY_FAC[region];
      const county = city.counties.find(c => c.type === 'clan_base');
      const regions = GENTRY_FAC_TO_STATES[factionId];
      const proposer = G.generals[fid].find(g => g.role !== 'ruler');
      const proposal = COURT_PROPOSALS_CIV.find(p => p.id === 'farm');
      const proposals = [{proposal,proposer,factionId,effectVal:proposal.baseVal}];
      county.loyalty = 50;
      _applyCourtDecisions(fid,proposals,[0]);
      const adopted = county.loyalty;
      // Repeat the region in the lookup to force the defensive duplicate-city branch.
      regions.push(region);
      try {
        _applyCourtDecisions(fid,proposals,[]);
      } finally { regions.pop(); }
      return [adopted,county.loyalty];
    });
    assert.deepEqual(clan,[60,54]);

    const politics = await page.evaluate(() => {
      const fid = G.playerFac, rival = 'wu';
      const candidates = G.generals[fid].filter(g => g.role !== 'ruler').slice(0,3);
      const posts = ALL_POSTS.filter(p => p.tier === 2 && p.track === 'mil');
      G.genPost = Object.fromEntries(candidates.map((g,i) => [g.name,posts[i].name]));
      G.genMerit[candidates[0].name] = 1;
      G.genMerit[candidates[1].name] = 80;
      G.genMerit[candidates[2].name] = 90;
      Object.values(G.cities).filter(c => c.fac === fid).slice(1).forEach(c => { c.fac = rival; });
      const capAfter = getPostSlots(fid).mil[1];
      const describePosts = () => candidates.map(g => [Boolean(G.genPost[g.name]),G.genLoyalty[g.name]]);
      const initial = describePosts();
      checkPostDowngrade(fid);
      const after = describePosts();
      checkPostDowngrade(fid);
      const repeat = describePosts();

      // Stage late-game eligibility while retaining actual scenario identities.
      G.turn = 24;
      for (const [id, count] of [[fid,10],[rival,20]]) {
        const cities = Object.values(G.cities);
        const needed = Math.max(0,count - cities.filter(c => c.fac === id).length);
        cities.filter(c => c.fac !== fid && c.fac !== rival).slice(0,needed).forEach(c => { c.fac = id; });
        G.reputation[id] = 60;
      }
      const hanBefore = Boolean(G.emperor);
      const doAndRepeat = id => {
        const eligible = canEnthrone(id);
        doEnthrone(id);
        const first = [getFactionIdentity(id).type,G.reputation[id],Boolean(G.emperor)];
        doEnthrone(id);
        return [eligible,first,[getFactionIdentity(id).type,G.reputation[id],Boolean(G.emperor)]];
      };
      const first = doAndRepeat(fid);
      const second = doAndRepeat(rival);
      return {capAfter,initial,after,repeat,hanBefore,first,second};
    });
    assert.equal(politics.capAfter,2);
    for (const [i,[appointed,loyalty]] of politics.after.entries()) {
      assert.equal(appointed, i >= politics.initial.length - politics.capAfter);
      assert.equal(loyalty, politics.initial[i][1] - (appointed ? 0 : 3));
    }
    assert.deepEqual(politics.repeat,politics.after);
    assert.equal(politics.hanBefore,true);
    assert.deepEqual(politics.first,[true,['emperor',70,false],['emperor',70,false]]);
    assert.deepEqual(politics.second,politics.first);
    consoleCollector.assertClean();
  } finally {
    await browser.close();
  }
}

module.exports = {run};
