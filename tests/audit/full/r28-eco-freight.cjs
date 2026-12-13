'use strict';

const assert = require('node:assert/strict');
const { runEconomyCase, setTech, fail } = require('../economy-case.cjs');

async function main() {
  await runEconomyCase((w, g) => {
    const donor = g.cities.chengdu;
    const receiver = g.cities.luocheng;
    const officer = '李严';
    const data = w.eval('GEN_MAP')[officer];
    assert.ok(data);
    g.generals.shu.push({ ...data, name: officer });
    const post = w.eval('CIV_POSTS.tier3[0].name');
    g.genPost[officer] = post;
    g.genPost['诸葛亮'] = post;
    setTech(w, 'shu', ['econ7']);
    const ownCities = Object.values(g.cities).filter(c => c.fac === 'shu');
    for (const c of ownCities) {
      Object.assign(c, { storage: 0, pop: 100000, popQuality: 100, garrison: 0, transferCD: 1,
        tags: [], base: { ...c.base, food: 0 }, buildings: {}, billetPool: [] });
    }
    Object.assign(donor, { transferCD: 0, storage: 1000 });
    donor.base.food = 400;
    receiver.transferCD = 0;
    g.transfers = [];
    g.foodAlertCards = [];
    g.supplyLines = {};
    g.resupplyOn = true;

    w.checkResupply();
    assert.equal(g.foodAlertCards.find(card => card.cityId === receiver.id).donor.id, donor.id);
    donor.transferCD = 1;
    receiver.storage = 120;
    w.checkResupply();
    const updated = g.foodAlertCards.find(card => card.cityId === receiver.id);
    assert.equal(updated.turns, 3);
    assert.equal(updated.donor, null);
    donor.transferCD = 0;
    receiver.storage = 720;
    w.checkResupply();
    assert.ok(!g.foodAlertCards.some(card => card.cityId === receiver.id));

    receiver.storage = 0;
    g.supplyLines[receiver.id] = { fromId: donor.id };
    assert.equal(w.cityDist(receiver.id, donor.id), 1);
    w.checkResupply();
    assert.equal(donor.storage, 1000 - 320);
    assert.equal(donor.transferCD, 6);
    assert.equal(g.transfers.length, 1);
    assert.equal(g.transfers[0].amount, Math.floor(320 * 0.97));
    assert.equal(g.transfers[0].turnsLeft, 1, 'Zhuge Liang takes one turn off, technology does not halve it twice');
    receiver.fac = 'wei';
    w.processTransfers();
    assert.equal(receiver.storage, 0, 'the receiver changed hands before delivery');
    assert.equal(g.transfers.length, 0);
    assert.equal(donor.transferCD, 5);
    w.checkResupply();
    assert.equal(donor.storage, 680);

    receiver.fac = 'shu';
    donor.transferCD = 0;
    receiver.pop = 25000;
    w.checkResupply();
    assert.equal(g.transfers.length, 0, 'a standing line requires over 200 stones');

    receiver.pop = 100000;
    donor.storage = 240;
    w.checkResupply();
    assert.equal(g.transfers.length, 0, 'donor requires strictly more than six turns');
    donor.storage = 241;
    w.checkResupply();
    assert.equal(donor.storage, 0);
    assert.equal(g.transfers[0].amount, Math.floor(241 * 0.97), 'short stock is the shipping basis');
    w.processTransfers();
    assert.equal(receiver.storage, Math.floor(241 * 0.97));
    assert.equal(g.transfers.length, 0);
    console.log('PASS donor refresh, route gates, simultaneous freight modifiers, capture and conservation');
  });
}

if (require.main === module) main().catch(fail);
