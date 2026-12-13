'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r23-envoy-scout-ledgers', context => context.route(/^https?:\/\//, route => route.abort()));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await start214ShuViaClicks(page);
    const result = await page.evaluate(() => {
      const f = G.factions.shu;
      const prepare = (gold, rng) => {
        f.res.gold = gold;
        G.strategyCD.shu = {};
        G._factionSchemeCount = {};
        G.scoutReveals = [];
        G._pendingEnvoyIntel = [];
        Math.random = () => rng;
      };
      const relation = (status, rel) => {
        for (const k of ['shu-wu', 'wu-shu']) G.diplo[k] = {status, rel};
      };
      const own = Object.values(G.cities).filter(c => c.fac === 'shu');
      const away = Object.values(G.cities).filter(c => c.fac !== 'shu');
      const adjacent = c => own.some(home => (ROAD_ADJ[home.id] || []).includes(c.id));
      const border = away.find(adjacent);
      const distant = away.find(c => !adjacent(c));
      const read = () => ({
        gold: f.res.gold, relation: G.diplo['shu-wu'].rel, scout: G.strategyCD.shu.scout ?? 0,
        envoy: G.strategyCD.shu.envoy ?? 0, uses: G._factionSchemeCount.shu ?? 0,
        reveals: structuredClone(G.scoutReveals), queue: structuredClone(G._pendingEnvoyIntel),
      });
      prepare(799, 0);
      relation('enemy', 35);
      stratEnvoy('wu');
      const enemy = read();
      relation('neutral', 19);
      stratEnvoy('wu');
      const wary = read();
      relation('neutral', 20);
      f.res.gold = 599;
      stratEnvoy('wu');
      const poor = read();
      prepare(600, 0.999);
      stratEnvoy('wu');
      const rebuffed = read();
      f.res.gold = 600;
      stratEnvoy('wu');
      const delayed = read();
      prepare(800, 0.999);
      stratScout(own[0].id);
      stratScout(distant.id);
      const invalid = read();
      G.scoutReveals.push({fid: 'shu', cityId: border.id, expiresAt: G.turn + 1});
      stratScout(border.id);
      const active = read();
      G.turn++;
      stratScout(border.id);
      const failed = read();
      f.res.gold = 800;
      stratScout(border.id);
      const blocked = read();
      tickStrategyCDs();
      return {enemy, wary, poor, rebuffed, delayed, invalid, active, failed, blocked,
        border: border.id, turn: G.turn, cdTick: G.strategyCD.shu.scout};
    });
    const blank = {scout: 0, envoy: 0, uses: 0, reveals: [], queue: []};
    assert.deepEqual(result.enemy, {gold: 799, relation: 35, ...blank});
    assert.deepEqual(result.wary, {gold: 799, relation: 19, ...blank});
    assert.deepEqual(result.poor, {gold: 599, relation: 20, ...blank});
    assert.deepEqual(result.rebuffed, {gold: 300, relation: 15, ...blank, envoy: 8, uses: 1});
    assert.deepEqual(result.delayed, {...result.rebuffed, gold: 600});
    assert.deepEqual(result.invalid, {gold: 800, relation: 15, ...blank});
    assert.deepEqual(result.active, {...result.invalid, reveals: [{fid: 'shu', cityId: result.border, expiresAt: result.turn}]});
    assert.deepEqual(result.failed, {...result.active, gold: 400, scout: 6, uses: 1});
    assert.deepEqual(result.blocked, {...result.failed, gold: 800});
    assert.equal(result.cdTick, 5);

    const envoy = await page.evaluate(() => {
      const f = G.factions.shu;
      const makeReady = () => {
        f.res.gold = 600;
        G.strategyCD.shu.envoy = 0;
        G._factionSchemeCount = {};
        for (const k of ['shu-wu', 'wu-shu']) G.diplo[k] = {status: 'neutral', rel: 30};
        Math.random = () => 0;
      };
      const ledger = () => ({reveal: structuredClone(G.scoutReveals),
        pending: structuredClone(G._pendingEnvoyIntel), gold: f.res.gold, rel: G.diplo['shu-wu'].rel});
      const active = {fid: 'shu', cityId: 'jianye', expiresAt: G.turn + 2};
      G.scoutReveals = [active];
      G._pendingEnvoyIntel = [];
      makeReady();
      stratEnvoy('wu');
      const duplicate = ledger();
      for (const def of CITIES_DEF.filter(c => c.isCapital)) {
        if (G.cities[def.id]?.fac === 'wu') G.cities[def.id].fac = 'wei';
      }
      G.scoutReveals = [];
      G._pendingEnvoyIntel = [];
      makeReady();
      stratEnvoy('wu');
      return {duplicate, noCapital: ledger(), active, turn: G.turn};
    });
    assert.deepEqual(envoy.duplicate, {reveal: [envoy.active],
      pending: [{targetFid: 'wu', turn: envoy.turn}], gold: 0, rel: 38});
    assert.deepEqual(envoy.noCapital, {...envoy.duplicate, reveal: []});

    assert.deepEqual(errors, []);
    console.log('PASS envoy and scout preconditions, refunds and replay leave one ledger entry');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
