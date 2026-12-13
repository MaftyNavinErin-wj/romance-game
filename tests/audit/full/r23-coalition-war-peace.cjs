'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r23-coalition-war-peace', context => context.route(/^https?:\/\//, route => route.abort()));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await start214ShuViaClicks(page);
    const result = await page.evaluate(() => {
      const pair = (a, b, status, rel) => {
        for (const k of [a + '-' + b, b + '-' + a]) G.diplo[k] = {status, rel};
      };
      const peek = (a, b) => [a + '-' + b, b + '-' + a].map(k => {
        const d = G.diplo[k];
        return [d.status, d.rel, d._warDeclaredTurn ?? null];
      });
      for (const [a, b] of [['shu', 'wei'], ['wu', 'wei'], ['nanman', 'shu']]) pair(a, b, 'neutral', 50);
      pair('shu', 'wu', 'ally', 85);
      pair('wei', 'nanman', 'ally', 85);
      G.turn = 30;
      G._diploCD_shu_wei = 0;
      diploWar('wei');
      const front = [peek('shu', 'wei'), peek('wu', 'wei'), peek('nanman', 'shu'), peek('shu', 'wu'), peek('wei', 'nanman')];
      const siege = (fac, siegeTarget) => ({
        fac, siegeTarget, status: 'siege', _siegeTurnCount: 4, squads: [{genName: fac}],
      });
      G.units = [siege('wei', 'chengdu'), siege('shu', 'xuchang'), siege('wu', 'xuchang'),
        siege('nanman', 'chengdu'), siege('wei', 'removed-city')];
      for (const id of ['chengdu', 'xuchang']) G.cities[id].siegeDecay = 0.2;
      delete G.diplo['shu-wei']._actedThisTurn;
      G.factions.shu.res.gold = 1000;
      Math.random = () => 0;
      diploArmistice('wei');
      const afterPeace = [peek('shu', 'wei'), peek('wu', 'wei'), peek('nanman', 'shu')];
      return {
        front, afterPeace,
        units: G.units.map(u => [u.fac, u.status, u.siegeTarget, u._siegeTurnCount]),
        decay: ['chengdu', 'xuchang'].map(id => G.cities[id].siegeDecay),
        cds: [G._diploCD_shu_wei, G._diploCD_wei_shu],
        spent: G.factions.shu.res.gold,
      };
    });
    assert.deepEqual(result.front, [
      [['enemy', 35, 30], ['enemy', 35, 30]],
      [['enemy', 35, 30], ['enemy', 35, 30]],
      [['enemy', 25, 30], ['enemy', 25, 30]],
      [['ally', 75, null], ['ally', 75, null]],
      [['ally', 85, null], ['ally', 85, null]],
    ]);
    assert.deepEqual(result.afterPeace.map(pair => pair.map(d => d[0])),
      [['neutral', 'neutral'], ['enemy', 'enemy'], ['enemy', 'enemy']]);
    assert.deepEqual(result.units, [
      ['wei', 'halt', null, 0], ['shu', 'halt', null, 0], ['wu', 'siege', 'xuchang', 4],
      ['nanman', 'siege', 'chengdu', 4], ['wei', 'siege', 'removed-city', 4],
    ]);
    assert.deepEqual(result.decay, [0.2, 0.2]);
    assert.deepEqual(result.cds, [15, 15]);
    assert.equal(result.spent, 0);
    assert.deepEqual(errors, []);
    console.log('PASS bilateral armistice preserves coalition wars and third-party sieges');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
