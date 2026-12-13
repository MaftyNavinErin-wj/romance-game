'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r22-poach-record-guards', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const state = await page.evaluate(() => {
      const fid = 'shu';
      const src = 'wei';
      const gen = G.generals[src].find(g => g.role !== 'ruler' && GEN_TAGS[g.name]?.clan);
      const name = gen.name;
      const loyalty = 35;
      G.turn = 40;
      G.genLoyalty[name] = G.loyaltyAccum[name] = loyalty;
      G.factions[fid].res.gold = 10000;
      G.recruitableGens[name] = { fid: src, since: G.turn - 2 };
      G.genJoinTurn[name] = G.turn - 9;
      G._poachCooldown = {};
      const account = () => ({ gold: G.factions[fid].res.gold,
        join: G.genJoinTurn[name], cooldown: G._poachCooldown[name] ?? null,
        memberships: Object.keys(G.generals).filter(f => hasFacGen(f, name)) });
      const initial = account();
      const missingField = executeClaudeActions(fid, [{ type: 'poach' }]).executed;
      G.generals[fid].push({ ...gen });
      const duplicateRecord = getPoachableRecord(name, fid);
      poachGen(name);
      G.generals[fid] = G.generals[fid].filter(g => g.name !== name);
      G.genJoinTurn[name]++;
      const probation = getPoachableRecord(name, fid);
      poachGen(name);
      G.genJoinTurn[name]--;
      const afterInvalid = account();
      const eligible = !!getPoachableRecord(name, fid);
      G._poachCooldown = undefined;
      const random = Math.random;
      Math.random = () => 0.99;
      try { poachGen(name); } finally { Math.random = random; }
      const afterAttempt = account();
      const original = G.generals[fid].find(g => g.role === 'ruler');
      original.role = 'general';
      const noRulerRate = _calcPoachRate(name, fid);
      original.role = 'ruler';
      return { name, missingField, duplicateRecord, probation, eligible, initial, afterInvalid, afterAttempt,
        noRulerRate, cost: Math.max(gen.com, gen.war, gen.int, gen.pol, gen.cha) >= 90 ? 3000 : 1500 };
    });
    assert.equal(state.missingField, 0);
    assert.deepEqual([state.duplicateRecord, state.probation], [null, null]);
    assert.equal(state.eligible, true);
    assert.deepEqual(state.initial, state.afterInvalid);
    assert.deepEqual(state.afterAttempt, { ...state.initial, gold: 10000 - state.cost, cooldown: 40 });
    assert.ok(state.noRulerRate >= 0.2 && state.noRulerRate <= 0.85);
    console.log('PASS poach duplicate and probation rejection plus legacy cooldown bootstrap');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
