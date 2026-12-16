'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r26-command-dispatch', context => context.route(/^https?:\/\//, route => route.abort()));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await start214ShuViaClicks(page);
    const result = await page.evaluate(() => {
      for (const key of ['wei-wu', 'wu-wei']) G.diplo[key] = {status: 'neutral', rel: 55};
      Math.random = () => 0;
      const result = executeClaudeActions('wei', [
        {type: 'diplo_demand_vassal', target_city: 'wu'},
        null,
        {type: 'set_tax', level: TAX.at(-1).id},
        {type: 'set_tax', level: TAX[0].id, army_leader: 'unused'},
        {type: 'set_corvee', level: CORVEE.at(-1).id},
        {type: 51},
        {type: 'unknown_orders'},
      ]);
      const invalid = executeClaudeActions('wei', {type: 'set_tax', level: TAX[0].id});
      const deadOwner = executeClaudeActions('unknown-faction', [{type: 'set_tax', level: TAX[0].id}]);
      return {
        actions: result._executedActions, counts: [result.executed, result.skipped], errors: result.errors,
        invalid, deadOwner, tax: G.factions.wei.taxId, mild: TAX[0].id, suzerain: getSuzerain('wu'),
        corvee: G.factions.wei.corveeId, intensive: CORVEE.at(-1).id,
      };
    });
    assert.equal(result.tax, result.mild);
    assert.equal(result.corvee, result.intensive);
    assert.equal(result.suzerain, 'wei');
    assert.deepEqual(result.counts, [4, 3]);
    assert.deepEqual(result.actions.map(act => act.type), ['set_tax','set_tax','set_corvee','diplo_demand_vassal']);
    assert.equal(result.actions[1].leader, 'unused');
    assert.equal(result.actions[3].target, 'wu');
    assert.deepEqual(result.errors, ['SKIP: 缺少指令类型', 'SKIP: 缺少指令类型', 'SKIP: unknown_orders {"type":"unknown_orders"}']);
    assert.deepEqual(result.invalid, {executed: 0, skipped: 0, errors: [], _executedActions: []});
    assert.equal(result.deadOwner.skipped, 1);

    const recovery = await page.evaluate(() => {
      const original = _execSetTax;
      const before = G.factions.wei.taxId;
      const level = CORVEE[0].id;
      _execSetTax = () => { throw new Error('fixture tax handler failure'); };
      try {
        const stats = executeClaudeActions('wei', [
          {type: 'set_tax', level: TAX.at(-1).id},
          {type: 'set_corvee', level},
        ]);
        return { before, after: G.factions.wei.taxId, corvee: G.factions.wei.corveeId, level, stats };
      } finally {
        _execSetTax = original;
      }
    });
    assert.equal(recovery.after, recovery.before);
    assert.equal(recovery.corvee, recovery.level);
    assert.deepEqual(recovery.stats, {
      executed: 1, skipped: 1, errors: ['ERR: set_tax — fixture tax handler failure'],
      _executedActions: [{type: 'set_corvee', level: recovery.level}],
    });

    assert.deepEqual(errors, []);
    console.log('PASS external action order, aliases and validation preserve only executed commands');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
