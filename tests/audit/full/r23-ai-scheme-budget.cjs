'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r23-ai-scheme-budget', context => context.route(/^https?:\/\//, route => route.abort()));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await start214ShuViaClicks(page);
    const result = await page.evaluate(() => {
      const actor = 'wei';
      const fac = G.factions[actor];
      const reset = (gold, rng) => {
        fac.res.gold = gold;
        G.strategyCD[actor] = {};
        G._factionSchemeCount = {};
        Math.random = () => rng;
      };
      const act = (type, params, cd) => {
        const r = executeClaudeActions(actor, [{type, ...params}]);
        return [r.executed, fac.res.gold, G.strategyCD[actor][cd] ?? 0, G._factionSchemeCount[actor] ?? 0];
      };
      const pair = {targetA: 'shu', targetB: 'wu'};
      const read = () => ['shu-wu', 'wu-shu'].map(k => [G.diplo[k].status, G.diplo[k].rel]);
      for (const k of ['shu-wu', 'wu-shu']) G.diplo[k] = {status: 'neutral', rel: 55};
      const drive = args => act('scheme_drive_wolf', args, 'driveWolf');
      reset(1499, 0);
      const poor = drive(pair);
      reset(2250, 0.999);
      const failed = drive(pair);
      const replay = drive(pair);
      const noWar = read();
      reset(1500, 0);
      const invalid = drive({targetA: 'wei', targetB: 'wu'});
      const accepted = drive(pair);
      const war = read();
      const cd = [G._diploCD_shu_wu, G._diploCD_wu_shu];
      reset(1200, 0.999);
      const tigers = args => act('scheme_two_tigers', args, 'twoTigers');
      const tied = tigers({targetA: 'shu', targetB: 'shu'});
      const tigersFailed = tigers(pair);
      reset(800, 0);
      const tigersHit = tigers(pair);
      const tigersRelation = read();
      const spy = args => act('scheme_spy', args, 'spy');
      const victim = G.generals.wu.find(g => g.role !== 'ruler').name;
      G.genLoyalty[victim] = 12;
      reset(1199, 0);
      const spyPoor = spy({target: 'wu', general: victim});
      reset(1200, 0);
      const spyHit = spy({target: 'wu', general: victim});
      const loyalty = [G.genLoyalty[victim], G.loyaltyAccum?.[victim], G.generals.wu.some(g => g.name === victim)];
      reset(1200, 0.999);
      const spyFailed = spy({target: 'wu', general: victim});
      return {poor, failed, replay, noWar, invalid, accepted, war, cd, tied, tigersFailed, tigersHit, tigersRelation,
        spyPoor, spyHit, loyalty, spyFailed};
    });
    assert.deepEqual(result.poor, [0, 1499, 0, 0]);
    assert.deepEqual(result.failed, [1, 1500, 12, 1]);
    assert.deepEqual(result.replay, [0, 1500, 12, 1]);
    assert.deepEqual(result.noWar, [['neutral', 55], ['neutral', 55]]);
    assert.deepEqual(result.invalid, [0, 1500, 0, 0]);
    assert.deepEqual(result.accepted, [1, 0, 12, 1]);
    assert.deepEqual(result.war, [['enemy', 40], ['enemy', 40]]);
    assert.deepEqual(result.cd, [15, 15]);
    assert.deepEqual(result.tied, [0, 1200, 0, 0]);
    assert.deepEqual(result.tigersFailed, [1, 800, 8, 1]);
    assert.deepEqual(result.tigersHit, [1, 0, 8, 1]);
    assert.deepEqual(result.tigersRelation, [['enemy', 20], ['enemy', 20]]);
    assert.deepEqual(result.spyPoor, [0, 1199, 0, 0]);
    assert.deepEqual(result.spyHit, [1, 0, 8, 1]);
    assert.deepEqual(result.loyalty, [0, 0, true]);
    assert.deepEqual(result.spyFailed, [1, 600, 8, 1]);

    const player = await page.evaluate(() => {
      const fid = 'shu';
      const fac = G.factions[fid];
      const victim = G.generals.wu.find(g => g.role !== 'ruler').name;
      const read = () => ({
        gold: fac.res.gold, cd: [G.strategyCD.shu.driveWolf ?? 0, G.strategyCD.shu.twoTigers ?? 0, G.strategyCD.shu.spy ?? 0],
        uses: G._factionSchemeCount.shu ?? 0, loyalty: G.genLoyalty[victim],
        inFaction: G.generals.wu.some(g => g.name === victim), wild: G.wildPool.includes(victim),
      });
      const reset = (gold, rng) => {
        fac.res.gold = gold;
        G.strategyCD.shu = {};
        G._factionSchemeCount = {};
        Math.random = () => rng;
      };
      G.genLoyalty[victim] = 18;
      reset(1199, 0);
      stratSpy('wu', victim);
      const spyPoor = read();
      reset(1800, 0.999);
      stratSpy('wu', victim);
      const spyFailed = read();
      Math.random = () => 0;
      stratSpy('wu', victim);
      const spyReplay = read();
      reset(1200, 0);
      stratSpy('wu', victim);
      const defected = read();
      reset(2250, 0.999);
      stratDriveWolf('wei', 'wu');
      const driveFailed = read();
      stratDriveWolf('wei', 'wu');
      const driveReplay = read();
      reset(1200, 0.999);
      stratTwoTigers('wei', 'wu');
      const tigersFailed = read();
      stratTwoTigers('wei', 'wu');
      const tigersReplay = read();
      return {spyPoor, spyFailed, spyReplay, defected, driveFailed, driveReplay, tigersFailed, tigersReplay};
    });
    const before = {gold: 1199, cd: [0, 0, 0], uses: 0, loyalty: 18, inFaction: true, wild: false};
    assert.deepEqual(player.spyPoor, before);
    assert.deepEqual(player.spyFailed, {...before, gold: 1200, cd: [0, 0, 8], uses: 1});
    assert.deepEqual(player.spyReplay, player.spyFailed);
    assert.deepEqual(player.defected, {gold: 0, cd: [0, 0, 8], uses: 1, loyalty: 3, inFaction: false, wild: true});
    assert.deepEqual(player.driveFailed, {...player.defected, gold: 1500, cd: [12, 0, 0]});
    assert.deepEqual(player.driveReplay, player.driveFailed);
    assert.deepEqual(player.tigersFailed, {...player.defected, gold: 800, cd: [0, 8, 0]});
    assert.deepEqual(player.tigersReplay, player.tigersFailed);

    assert.deepEqual(errors, []);
    console.log('PASS external scheme authorization, failure refunds, war, and loyalty ledgers');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
