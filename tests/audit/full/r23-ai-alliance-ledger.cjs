'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r23-ai-alliance-ledger', context => context.route(/^https?:\/\//, route => route.abort()));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await start214ShuViaClicks(page);
    const result = await page.evaluate(() => {
      const fid = 'wei';
      const target = 'wu';
      const fac = G.factions[fid];
      const read = () => ({
        gold: fac.res.gold, cd: G._diploCD_wei_wu,
        pairs: ['wei-wu', 'wu-wei'].map(k => [G.diplo[k].status, G.diplo[k].rel]),
      });
      const stage = (status, rel, gold, cd, roll) => {
        for (const k of ['wei-wu', 'wu-wei']) G.diplo[k] = {status, rel};
        fac.res.gold = gold;
        G._diploCD_wei_wu = cd;
        Math.random = () => roll;
      };
      const run = (type, extra = {}) => {
        const report = executeClaudeActions(fid, [{type, target, ...extra}]);
        return {executed: report.executed, ...read()};
      };
      stage('neutral', 74, 500, 0, 0);
      const badRelation = run('propose_alliance');
      stage('neutral', 75, 499, 0, 0);
      const poor = run('propose_alliance');
      stage('neutral', 75, 1000, 0, 0.999);
      const declined = run('propose_alliance');
      const blocked = run('propose_alliance');
      const truth = [];
      for (let i = 0; i < 5; i++) {
        _decayDiploCDForFac(fid);
        truth.push(G._diploCD_wei_wu);
      }
      Math.random = () => 0;
      const accepted = run('propose_alliance');
      const broken = run('break_alliance');
      const repeatedBreak = run('break_alliance');
      stage('enemy', 35, 999, 0, 0);
      const cannotPeace = run('diplo_armistice');
      stage('enemy', 35, 1000, 0, 0.999);
      const refusedPeace = run('diplo_armistice');
      return {badRelation, poor, declined, blocked, truth, accepted, broken, repeatedBreak, cannotPeace, refusedPeace};
    });
    const both = (executed, gold, cd, status, rel) => ({executed, gold, cd, pairs: [[status, rel], [status, rel]]});
    assert.deepEqual(result.badRelation, both(0, 500, 0, 'neutral', 74));
    assert.deepEqual(result.poor, both(0, 499, 0, 'neutral', 75));
    assert.deepEqual(result.declined, both(1, 750, 5, 'neutral', 77));
    assert.deepEqual(result.blocked, {...result.declined, executed: 0});
    assert.deepEqual(result.truth, [4, 3, 2, 1, 0]);
    assert.deepEqual(result.accepted, both(1, 250, 0, 'ally', 77));
    assert.deepEqual(result.broken, both(1, 250, 0, 'neutral', 57));
    assert.deepEqual(result.repeatedBreak, {...result.broken, executed: 0});
    assert.deepEqual(result.cannotPeace, both(0, 999, 0, 'enemy', 35));
    assert.deepEqual(result.refusedPeace, both(1, 700, 0, 'enemy', 38));

    const orders = await page.evaluate(() => {
      const fid = 'wei';
      const target = 'wu';
      const fac = G.factions[fid];
      const initialMoney = 2200;
      fac.res.gold = initialMoney;
      G.reputation.wei = 30;
      fac._postBuffs = {};
      for (const key of ['wei-wu', 'wu-wei']) G.diplo[key] = {status: 'neutral', rel: 40};
      const gifts = executeClaudeActions(fid, [
        {type: 'diplo_gift', target: 'wei', level: 1},
        {type: 'diplo_gift', target, level: '1'},
        {type: 'diplo_gift', target, level: 3},
        {type: 'diplo_gift', target, level: 1},
      ]);
      const gold = fac.res.gold;
      const rel = [G.diplo['wei-wu'].rel, G.diplo['wu-wei'].rel];
      const bogus = ['declare_war', 'propose_alliance', 'break_alliance', 'diplo_armistice',
        'diplo_demand_vassal', 'diplo_submit_vassal', 'diplo_release_vassal']
        .map(type => ({type, target: fid}));
      const denied = executeClaudeActions(fid, bogus);
      return {gifts: [gifts.executed, gifts.skipped], gold, rel, denied: [denied.executed, denied.skipped],
        after: fac.res.gold, status: G.diplo['wei-wu'].status};
    });
    assert.deepEqual(orders.gifts, [1, 3]);
    assert.equal(orders.gold, 200);
    assert.deepEqual(orders.rel, [55, 55]);
    assert.deepEqual(orders.denied, [0, 7]);
    assert.equal(orders.after, 200);
    assert.equal(orders.status, 'neutral');

    assert.deepEqual(errors, []);
    console.log('PASS external alliance cool-off and peace refunds are charged once per attempt');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
