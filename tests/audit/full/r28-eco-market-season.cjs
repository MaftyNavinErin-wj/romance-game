'use strict';

const assert = require('node:assert/strict');
const { runEconomyCase, fail } = require('../economy-case.cjs');

async function main() {
  await runEconomyCase((w, g) => {
    const player = g.factions.shu;
    const seller = g.factions.wu;
    const offers = w._getTradeOffers('wu');
    const wood = offers.find(offer => offer.res === 'wood');
    assert.ok(wood);
    const city = w._findTradeCity('wu', wood.cityTag);
    assert.ok(city);
    const turn = g.turn;
    const beforeSeller = { ...seller.res };
    const tradeState = () => [player.res.gold, player.res.wood, g.diplo['shu-wu'].rel,
      g._tradeCD?.shu_wu || 0, (g.scoutReveals || []).length];
    const resetAction = () => { delete g.diplo['shu-wu']._actedThisTurn; };
    const rejected = resource => {
      const before = tradeState();
      w.diploTrade('wu', resource);
      assert.deepEqual(tradeState(), before);
    };
    for (const key of ['shu-wu', 'wu-shu']) Object.assign(g.diplo[key], { status: 'neutral', rel: 29 });
    g._tradeCD = {};
    g.scoutReveals = [];
    Object.assign(player.res, { gold: wood.cost * 2, wood: 0 });
    rejected('wood');
    g.diplo['shu-wu'].rel = 30;
    g.diplo['wu-shu'].rel = 30;
    rejected('horses-not-sold');
    g.scoutReveals.push({ fid: 'shu', cityId: city.id, expiresAt: turn + 2 });
    w.diploTrade('wu', 'wood');
    assert.deepEqual(tradeState(), [wood.cost, wood.qty, 32, turn + 9, 1]);
    assert.equal(g.scoutReveals[0].expiresAt, turn + 2, 'active reveal is reused');
    assert.deepEqual({ ...seller.res }, beforeSeller);
    rejected('wood');
    g.turn = turn + 8;
    resetAction();
    rejected('wood');
    g.turn++;
    resetAction();
    g.scoutReveals = g.scoutReveals.filter(entry => entry.expiresAt > g.turn);
    w.diploTrade('wu', 'wood');
    assert.deepEqual(tradeState(), [0, wood.qty * 2, 34, turn + 18, 1]);
    assert.equal(g.scoutReveals[0].cityId, city.id);
    assert.equal(g.scoutReveals[0].expiresAt, turn + 12);
    assert.deepEqual({ ...seller.res }, beforeSeller);
    console.log('PASS market denial, exactly one quarterly debit, cooldown boundary and intelligence reuse');
  });
}

if (require.main === module) main().catch(fail);
