'use strict';

const assert = require('node:assert/strict');
const { runEconomyCase, fail } = require('../economy-case.cjs');

async function main() {
  await runEconomyCase((w, g) => {
    const offer = w._getTradeOffers('wu').find(item => item.res === 'wood');
    assert.ok(offer);
    const city = w._findTradeCity('wu', offer.cityTag);
    const relations = status => {
      for (const pair of ['shu-wu', 'wu-shu']) {
        Object.assign(g.diplo[pair], { status, rel: 50, _actedThisTurn: false });
      }
    };
    const resources = () => [g.factions.shu.res.gold, g.factions.shu.res.wood,
      g.factions.wu.res.gold, g.factions.wu.res.wood];
    relations('enemy');
    g.factions.shu.res.gold = offer.cost;
    const before = resources();
    w.diploTrade('wu', 'wood');
    assert.deepEqual(resources(), before);
    assert.equal(g.diplo['shu-wu']._actedThisTurn, false);
    assert.equal(g._tradeCD.shu_wu, undefined);

    relations('neutral');
    const old = JSON.parse(w._serializeG());
    delete old.scoutReveals;
    delete old.reputation;
    w._deserializeG(JSON.stringify(old));
    assert.equal(g.scoutReveals, undefined);
    assert.equal(g.reputation, undefined);
    w.diploTrade('wu', 'wood');
    assert.deepEqual(resources(), [0, before[1] + offer.qty, before[2], before[3]]);
    assert.equal(g._tradeCD.shu_wu, g.turn + 9);
    assert.equal(g.diplo['shu-wu'].rel, 52);
    assert.equal(g.diplo['wu-shu'].rel, 52);
    assert.equal(g.diplo['shu-wu']._actedThisTurn, true);
    assert.equal(g.scoutReveals.length, 1);
    const reveal = g.scoutReveals[0];
    assert.deepEqual({ ...reveal }, { fid: 'shu', cityId: city.id, expiresAt: g.turn + 3 });

    g.factions.shu.res.gold = 500;
    const preAgreement = resources();
    w.cancelTradeAgreement('wu');
    assert.deepEqual(resources(), preAgreement);
    assert.equal(g.reputation, undefined);
    assert.equal(g.diplo['shu-wu'].rel, 52);
    w.diploTradeAgreement('wu');
    assert.equal(g.factions.shu.res.gold, 0);
    assert.equal(w.hasTradeAgreement('shu', 'wu'), true);
    assert.equal(g.diplo['shu-wu'].rel, 57);
    w.cancelTradeAgreement('wu');
    assert.equal(w.hasTradeAgreement('shu', 'wu'), false);
    assert.equal(g.factions.shu.res.gold, 0);
    assert.equal(g.diplo['shu-wu'].rel, 49);
    assert.equal(g.diplo['wu-shu'].rel, 49);
    assert.equal(g.reputation.shu, 77);
  });
  console.log('PASS economy market hostility, old save intelligence restoration and agreement cancellation ledger');
}

if (require.main === module) main().catch(fail);
