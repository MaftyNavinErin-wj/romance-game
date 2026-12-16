'use strict';

const assert = require('node:assert/strict');
const { runEconomyCase, setTech, fail } = require('../economy-case.cjs');

async function main() {
  await runEconomyCase((w, g) => {
    const donor = g.cities.chengdu;
    const target = g.cities.luocheng;
    const undersized = g.cities.yizhou_n;
    assert.equal(w.cityDist(donor.id, target.id), 1);
    assert.equal(w.findBestDonor('missing'), null);
    setTech(w, 'shu', []);
    delete g.genPost['诸葛亮'];
    delete g.genPost['李严'];
    delete g.genPost['蒋琬'];
    g.factions.shu._postBuffs = {};
    g.transfers = [];
    const cities = Object.values(g.cities).filter(c => c.fac === 'shu');
    for (const c of cities) {
      Object.assign(c, { pop: 62500, popQuality: 100, garrison: 0, storage: 0, transferCD: 1,
        tags: [], base: { ...c.base, food: 0 }, buildings: {}, billetPool: [] });
    }
    Object.assign(donor, { transferCD: 0, storage: 500 });
    donor.base.food = 1000;
    Object.assign(undersized, { pop: 62499, transferCD: 0 });
    target.transferCD = 0;
    w.aiDoTransfer('shu');
    assert.equal(donor.storage, 300);
    assert.equal(g.transfers.length, 1);
    const shipment = g.transfers[0];
    assert.equal(donor.transferCD, 6);
    assert.equal(shipment.to, target.id);
    assert.equal(shipment.amount, 190);
    assert.equal(shipment.turnsLeft, 2);
    // Old convoy records lack a faction and resolve it from the existing donor city.
    delete shipment.fac;
    w.processTransfers();
    assert.equal(g.transfers.length, 1);
    assert.equal(target.storage, 0);
    w.processTransfers();
    assert.equal(target.storage, 190);
    assert.equal(undersized.storage, 0);
    assert.equal(g.transfers.length, 0);

    target.storage = 0;
    donor.transferCD = 0;
    w.aiDoTransfer('shu');
    assert.equal(g.transfers.length, 1);
    const nextShipment = g.transfers[0];
    const receivingCity = g.cities[nextShipment.to];
    const distance = w.cityDist(donor.id, receivingCity.id);
    const loss = distance <= 1 ? 0.05 : distance <= 2 ? 0.12 : 0.2;
    const arrival = Math.floor(200 * (1 - loss));
    assert.equal(nextShipment.fac, 'shu');
    assert.equal(nextShipment.amount, arrival);
    assert.equal(receivingCity.storage, 0);
    assert.equal(donor.storage, 100);
    donor.fac = 'wei';
    const turns = nextShipment.turnsLeft;
    for (let tick = 0; tick < turns; tick++) w.processTransfers();
    assert.equal(receivingCity.storage, arrival, 'a new record retains its sender after source capture');
    assert.equal(donor.storage, 100);
    assert.equal(g.transfers.length, 0);
    console.log('PASS AI shipment at 200 stones, old record compatibility, owner changes and in-transit loss');
  }, 'wei');
}

if (require.main === module) main().catch(fail);
