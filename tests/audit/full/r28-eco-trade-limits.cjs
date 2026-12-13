'use strict';

const assert = require('node:assert/strict');
const { runEconomyCase, fail } = require('../economy-case.cjs');

async function main() {
  await runEconomyCase((w, g) => {
    const player = 'shu';
    const faction = g.factions[player];
    const relations = (first, second, patch) => {
      for (const key of [first + '-' + second, second + '-' + first]) {
        Object.assign(g.diplo[key], patch);
      }
    };
    const agreement = (first, second) => ({ factions: [first, second], since: g.turn });
    faction.res.gold = 1000;
    const balance = () => ({
      gold: faction.res.gold, partner: g.factions.wu.res.gold,
      relation: g.diplo['shu-wu'].rel, agreementCount: g._tradeAgreements?.length || 0,
    });
    function reject() {
      const before = balance();
      w.diploTradeAgreement('wu');
      assert.deepEqual(balance(), before);
    }
    g._tradeAgreements = [];
    relations('shu', 'wu', { status: 'neutral', rel: 49 });
    reject();
    relations('shu', 'wu', { status: 'vassal', suzerain: 'wu', rel: 50 });
    reject();
    relations('shu', 'wu', { status: 'vassal', suzerain: 'shu', rel: 50 });
    reject();
    relations('shu', 'wu', { status: 'neutral', suzerain: null, rel: 50 });
    g._tradeAgreements = [agreement('shu', 'wei'), agreement('shu', 'nanman')];
    reject();
    g._tradeAgreements = [agreement('wu', 'wei'), agreement('wu', 'nanman')];
    reject();
    g._tradeAgreements = undefined;
    w.diploTradeAgreement('wu');
    assert.equal(faction.res.gold, 500);
    assert.equal(g.diplo['wu-shu'].rel, 55);
    reject();
    relations('shu', 'wu', { status: 'ally', rel: 20 });
    w._cleanTradeAgreements();
    assert.equal(w.hasTradeAgreement('shu', 'wu'), true);
    const count = Object.values(g.cities).filter(c => c.fac === 'wu').length;
    g.cities.chengdu.buildings.tradepost = 4;
    assert.equal(w.calcTradeAgrIncome('shu'), Math.floor(count * 5 * 1.2 * 1.2));
    relations('shu', 'wu', { rel: 19.99 });
    w._cleanTradeAgreements();
    assert.equal(w.calcTradeAgrIncome('shu'), 0);

    relations('shu', 'wu', { status: 'neutral', rel: 55 });
    relations('shu', 'wei', { status: 'neutral', rel: 54 });
    relations('shu', 'nanman', { status: 'neutral', rel: 54 });
    faction.res.gold = 1000;
    w.Math.random = () => 0.31;
    w.aiDoTradeAgreement('shu');
    assert.equal(faction.res.gold, 1000);
    w.Math.random = () => 0.30;
    g._tradeAgreements = undefined;
    w.aiDoTradeAgreement('shu');
    assert.equal(faction.res.gold, 500);
    assert.equal(w.hasTradeAgreement('shu', 'wu'), true);
    relations('shu', 'wu', { status: 'enemy' });
    w._cleanTradeAgreements();
    assert.equal(w.hasTradeAgreement('shu', 'wu'), false);

    relations('shu', 'wu', { status: 'neutral', rel: 60 });
    g._tradeAgreements = [agreement('shu', 'wu')];
    for (const c of Object.values(g.cities)) if (c.fac === 'wu') c.fac = 'shu';
    assert.equal(w.calcTradeAgrPartnerIncome('shu', 'wu'), 0);
    w._cleanTradeAgreements();
    assert.equal(g._tradeAgreements.length, 0);
    console.log('PASS trade sign denial boundaries, capped partner multiplier and termination routes');
  });
}

if (require.main === module) main().catch(fail);
