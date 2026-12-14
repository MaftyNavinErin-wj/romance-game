'use strict';

const assert = require('node:assert/strict');
const { runEconomyCase, setTech, fail } = require('../economy-case.cjs');

async function main() {
  await runEconomyCase((w, g) => {
    const donor = g.cities.chengdu;
    const cities = Object.values(g.cities).filter(city => city.fac === 'shu');
    const receiver = cities.find(city => w.cityDist(donor.id, city.id) > 2);
    assert.ok(receiver, 'the scenario includes a friendly city more than two road legs away');
    const distance = w.cityDist(donor.id, receiver.id);
    setTech(w, 'shu', []);
    for (const officer of ['诸葛亮', '李严', '蒋琬']) delete g.genPost[officer];
    g.factions.shu._postBuffs = {};
    for (const city of cities) {
      Object.assign(city, { storage: 0, pop: 100000, popQuality: 100, garrison: 0, transferCD: 1,
        tags: [], base: { ...city.base, food: 0 }, buildings: {}, billetPool: [] });
    }
    Object.assign(donor, { storage: 1000, transferCD: 0 });
    donor.base.food = 400;
    receiver.transferCD = 0;
    g.transfers = [];
    g.foodAlertCards = [];
    g.supplyLines = { [receiver.id]: { fromId: donor.id } };
    g.resupplyOn = false;
    receiver.storage = 720;
    w.renderLeft();
    w.document.getElementById('resTog').click();
    assert.equal(g.resupplyOn, true);
    w.checkResupply();
    assert.equal(receiver.storage, 720);
    assert.equal(donor.storage, 1000);
    assert.equal(g.transfers.length, 0, 'eighteen turns is outside the dispatch threshold');

    receiver.storage = 719;
    w.checkResupply();
    assert.equal(donor.storage, 680);
    assert.equal(donor.transferCD, 6);
    assert.equal(g.transfers.length, 1);
    assert.equal(g.transfers[0].amount, 256);
    const duration = Math.ceil(distance * 1.5);
    assert.equal(g.transfers[0].turnsLeft, duration);
    for (let turn = 1; turn < duration; turn++) w.processTransfers();
    assert.equal(receiver.storage, 719);
    assert.equal(g.transfers.length, 1);
    w.processTransfers();
    assert.equal(receiver.storage, 975);
    assert.equal(g.transfers.length, 0);

    const aiToggle = () => w.executeClaudeActions('wei', [{ type: 'toggle_resupply' }]).executed;
    assert.equal(aiToggle(), 1);
    assert.equal(g._facResupply.wei, true);
    assert.equal(aiToggle(), 1);
    assert.equal(g._facResupply.wei, false);
    assert.equal(g.resupplyOn, true, 'AI orders leave the player line enabled');

    donor.transferCD = 0;
    receiver.storage = 0;
    w.checkResupply();
    assert.equal(g.transfers.length, 1);
    receiver.fac = 'wei';
    for (let turn = 0; turn < duration; turn++) w.processTransfers();
    assert.equal(g.transfers.length, 0);
    assert.equal(receiver.storage, 0);
    assert.equal(donor.storage, 360, 'a captured receiver neither credits nor refunds the convoy');
  });

  await runEconomyCase((w, g) => {
    const donor = g.cities.bazhong;
    const receiver = g.cities.yiling;
    g.units = [];
    setTech(w, 'shu', []);
    Object.assign(donor, { pop: 26000, storage: 26000, morale: 60, popQuality: 80 });
    Object.assign(receiver, { pop: 30000, storage: 1000, morale: 60, popQuality: 80 });
    assert.equal(w.canMigrate(donor.id).ok, true);
    assert.ok(w.getMigrateTargets(donor.id).includes(receiver.id));
    w.executeMigration(donor.id, receiver.id, 0.5);
    assert.equal(donor.pop, 25000);
    assert.equal(receiver.pop, 30600);
    assert.equal(receiver.storage, 1000);
    assert.equal(donor.storage, 25600);
    const settled = () => JSON.stringify({ donor, receiver, ethos: g.factions.shu.ethos, turnUsed: g._migratedThisTurn });
    const after = settled();
    w.executeMigration(donor.id, receiver.id, 0.5);
    assert.equal(settled(), after, 'a confirmation with no movable residents leaves both cities unchanged');
  });
  console.log('PASS economy supply threshold, long-route delivery, enemy capture, AI toggle and population floor');
}

if (require.main === module) main().catch(fail);
