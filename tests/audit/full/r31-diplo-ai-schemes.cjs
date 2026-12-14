'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function main() {
  const { browser, page } = await launchGame('r31-diplo-ai-schemes');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await start214ShuDirect(page);
    const cases = await page.evaluate(() => {
      const victim = G.generals.wu.find(general => general.role !== 'ruler');
      const fid = 'wei';
      const city = Object.values(G.cities).find(city => city.fac === 'wu');
      const cases = {
        tigers: { key: 'twoTigers', cost: 800, order: { type: 'scheme_two_tigers', targetA: 'shu', targetB: 'wu' } },
        spy: { key: 'spy', cost: 1200, order: { type: 'scheme_spy', target: 'wu', general: victim.name } },
        rumor: { key: 'rumor', cost: 600, order: { type: 'scheme_rumor', target: 'wu', city: city.id } },
        wolf: { key: 'driveWolf', cost: 1500, order: { type: 'scheme_drive_wolf', targetA: 'shu', targetB: 'wu' } },
      };
      const read = key => ({
        gold: G.factions[fid].res.gold,
        cd: G.strategyCD[fid][key],
        attempts: G._factionSchemeCount[fid] ?? 0,
        relations: ['shu-wu', 'wu-shu'].map(pair => [G.diplo[pair].status, G.diplo[pair].rel]),
        loyalty: G.genLoyalty[victim.name], accumulated: G.loyaltyAccum[victim.name],
        morale: city.morale,
      });
      const stage = ({ key, cost }, { roll = 0, short = false, enemy = false } = {}) => {
        G.factions[fid].res.gold = cost - Number(short);
        G.strategyCD[fid][key] = 0;
        G._factionSchemeCount = { [fid]: 0 };
        G.genLoyalty[victim.name] = G.loyaltyAccum[victim.name] = 80;
        city.morale = 19;
        for (const pair of ['shu-wu', 'wu-shu']) G.diplo[pair] = { status: enemy ? 'enemy' : 'neutral', rel: 55 };
        Math.random = () => roll;
        return read(key);
      };
      const run = ({ key, order }, actions = [order]) => {
        const report = executeClaudeActions(fid, actions);
        return { executed: report.executed, skipped: report.skipped,
          exceptions: report.errors.filter(error => error.startsWith('ERR:')), state: read(key) };
      };
      const savedRandom = Math.random;
      try {
        const results = {};
        for (const name of ['tigers', 'spy', 'rumor']) {
          const config = cases[name];
          const short = stage(config, { short: true });
          const belowCost = run(config);
          const ready = stage(config, { roll: 0.9999 });
          const failed = run(config);
          // Make the order affordable again. The active cooldown must prevent another charge.
          G.factions[fid].res.gold = config.cost;
          const retry = run(config);
          stage(config);
          const success = run(config, [config.order, { ...config.order }]);
          results[name] = { short, belowCost, ready, failed, retry, success };
        }

        const spy = cases.spy;
        const beforeSelf = stage(spy);
        const self = run(spy, [{ ...spy.order, target: fid }]);
        const targetRoster = G.generals.wu;
        try {
          // A ruler-only faction has no eligible subject for a successful spy roll.
          G.generals.wu = targetRoster.filter(general => general.role === 'ruler');
          results.noVictim = run(spy);
        } finally {
          G.generals.wu = targetRoster;
        }
        results.self = { beforeSelf, result: self };

        const wolf = cases.wolf;
        const alreadyAtWar = stage(wolf, { enemy: true });
        const duplicateWar = run(wolf, [wolf.order, { ...wolf.order }]);
        const neutral = stage(wolf);
        const declared = run(wolf);
        const warTurn = ['shu-wu', 'wu-shu'].map(pair => G.diplo[pair]._warDeclaredTurn === G.turn);
        const warCooldown = [G._diploCD_shu_wu, G._diploCD_wu_shu];
        results.wolf = { alreadyAtWar, duplicateWar, neutral, declared, warTurn, warCooldown };
        return results;
      } finally {
        Math.random = savedRandom;
      }
    });

    const settled = (executed, skipped, state) => ({ executed, skipped, exceptions: [], state });
    for (const [name, cost, cd, changed] of [
      ['tigers', 800, 8, { relations: [['neutral', 35], ['neutral', 35]] }],
      ['spy', 1200, 8, { loyalty: 65, accumulated: 65 }],
      ['rumor', 600, 6, { morale: 0 }],
    ]) {
      const { short, belowCost, ready, failed, retry, success } = cases[name];
      assert.equal(short.gold, cost - 1, name);
      assert.deepEqual(belowCost, settled(0, 1, short), name);
      assert.deepEqual(failed, settled(1, 0, { ...ready, gold: cost / 2, cd, attempts: 1 }), name);
      assert.deepEqual(retry, settled(0, 1, { ...failed.state, gold: cost }), name);
      assert.deepEqual(success, settled(1, 1, { ...ready, gold: 0, cd, attempts: 1, ...changed }), name);
    }
    assert.deepEqual(cases.self.result, settled(0, 1, cases.self.beforeSelf));
    assert.deepEqual(cases.noVictim.exceptions, []);
    assert.equal(cases.noVictim.state.loyalty, cases.self.beforeSelf.loyalty);
    assert.equal(cases.noVictim.state.accumulated, cases.self.beforeSelf.accumulated);

    const { alreadyAtWar, duplicateWar, neutral, declared, warTurn, warCooldown } = cases.wolf;
    // Preserve evidence of no-effect attempts without requiring their current cost.
    assert.deepEqual(duplicateWar.exceptions, []);
    assert.deepEqual(duplicateWar.state.relations, alreadyAtWar.relations);
    assert.ok(duplicateWar.state.attempts <= 1);
    console.log('Diagnostic no-effect orders', JSON.stringify({spy:cases.noVictim, wolf:duplicateWar}));
    assert.equal(declared.executed, 1);
    assert.equal(declared.skipped, 0);
    assert.deepEqual(declared.exceptions, []);
    assert.deepEqual(declared.state, { ...neutral, gold: 0, cd: 12, attempts: 1,
      relations: [['enemy', 40], ['enemy', 40]] });
    assert.deepEqual(warTurn, [true, true]);
    assert.deepEqual(warCooldown, [15, 15]);
    assert.deepEqual(errors, []);
    console.log('PASS diplomacy AI scheme costs, refunds, cooldown, target validation and war settlement');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
