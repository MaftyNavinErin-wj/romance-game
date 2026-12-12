'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r16-rebellion-ledger', context => context.route('https://fonts.googleapis.com/**', route =>
    route.fulfill({ contentType: 'text/css', body: '' })));
  try {
    const result = await page.evaluate(async () => {
      startAs('wei', '214');
      const fromId = 'xuchang';
      const destId = 'ye';
      for (const city of Object.values(G.cities)) {
        if (city.fac === 'wei' && ![fromId, destId].includes(city.id)) city.fac = 'wu';
        city.morale = 60;
      }
      for (const [id, fac] of Object.entries(G.factions)) fac._eliminated = id !== G.playerFac;
      for (const relation of Object.values(G.diplo)) if (relation.status === 'vassal') relation.status = 'neutral';
      for (const key of ['wei-shu', 'shu-wei']) G.diplo[key] = { rel: 65, status: 'neutral' };
      G.units = [];
      G.genPost = {};
      G._tradeAgreements = [];
      G.transfers = [];
      G._eventCooldown = Object.fromEntries(EVENT_DEFS.map(def => [def.id, 100]));
      G.resupplyOn = false;
      G.courtDecrees = [];
      G.factions.wei.corveeId = 'low';
      Object.assign(G.factions.wei.res, { gold: 1000, wood: 300 });
      const from = G.cities[fromId];
      const dest = G.cities[destId];
      Object.assign(from, { storage: 100000, transferCD: 0 });
      Object.assign(dest, { storage: 50000, garrison: 0, pop: 100000, prefect: null,
        buildings: {}, buildQueue: [], _lastBuildFac: 'wei', majorRebellionCooldown: 0, minorRebellionCooldown: 0 });
      const shipment = getGrainShipment(from, 900, 2, 0.10);
      diploTradeAgreement('shu');
      const afterSigning = [G.factions.wei.res.gold, hasTradeAgreement('shu', 'wei')];
      buildBld(destId, 'market');
      const sent = doTransfer(fromId, destId, 900, 2, 0.10, true);
      const dispatched = [G.factions.wei.res.gold, G.factions.wei.res.wood, sent, from.storage, G.transfers[0].amount];
      const checkpoint = _serializeG();

      async function replay(morale, withShipment = true) {
        _deserializeG(checkpoint);
        if (!withShipment) G.transfers = [];
        const city = G.cities[destId];
        city.morale = morale;
        const turn = G.turn;
        const trace = [];
        _fastForward = true;
        Math.random = () => 0.02;
        try {
          for (let i = 0; i < 2; i++) {
            const openingStock = city.storage;
            await nextTurn();
            trace.push({
              offset: G.turn - turn,
              owner: city.fac,
              stock: city.storage,
              openingStock,
              fortification: city.garrison,
              queue: city.buildQueue.map(q => [q.id, q.turnsLeft]),
              market: city.buildings.market ?? 0,
              freight: G.transfers.map(job => [job.amount, job.turnsLeft]),
              cooldown: G.cities[fromId].transferCD,
              agreement: hasTradeAgreement('shu', 'wei'),
              accrued: G.factions.shu._tradeAgrIncome,
              transport: G.logs.filter(entry => entry.msg.includes('调粮') && entry.msg.includes(city.name)).map(entry => entry.msg),
              revolt: G._cityChangeLog?.findLast(event => event.cityId === city.id && event.to === 'rebel') ?? null,
            });
          }
        } finally {
          _fastForward = false;
        }
        return trace;
      }
      return { afterSigning, dispatched, shipment, uprising: await replay(5), quiet: await replay(60),
        withoutShipment: await replay(60, false) };
    });

    assert.deepEqual(result.afterSigning, [500, true]);
    assert.deepEqual(result.dispatched, [0, 0, 900, 99100, 810]);
    assert.deepEqual(result.shipment, { sent: 900, net: 810, effectiveLossRate: 0.10, effectiveTurns: 2 });
    const [unrest, failed] = result.uprising;
    const [stable, arrived] = result.quiet;
    for (const first of [unrest, stable]) {
      assert.deepEqual([first.offset, first.queue, first.market, first.freight, first.cooldown, first.agreement, first.accrued],
        [1, [['market', 1]], 0, [[810, 1]], 5, true, 10]);
      assert.deepEqual(first.transport, []);
    }
    assert.equal(unrest.owner, 'rebel');
    assert.equal(unrest.fortification, 0);
    assert.deepEqual([unrest.revolt.cityId, unrest.revolt.from, unrest.revolt.to], ['ye', 'wei', 'rebel']);
    assert.equal(stable.owner, 'wei');
    assert.equal(stable.revolt, null);
    assert.deepEqual([failed.offset, failed.owner, failed.queue, failed.market, failed.freight, failed.cooldown, failed.agreement, failed.accrued],
      [2, 'rebel', [['market', 1]], 0, [], 4, true, 5]);
    assert.equal(failed.stock, failed.openingStock);
    assert.equal(failed.transport.length, 1);
    assert.match(failed.transport[0], /调粮失败.*810.*散失/);
    assert.deepEqual([arrived.offset, arrived.owner, arrived.queue, arrived.market, arrived.freight, arrived.cooldown, arrived.agreement, arrived.accrued],
      [2, 'wei', [], 1, [], 4, true, 10]);
    assert.equal(arrived.stock, result.withoutShipment[1].stock + 810);
    assert.equal(arrived.transport.length, 1);
    assert.match(arrived.transport[0], /调粮抵达.*810/);
    consoleCollector.assertClean();
    console.log('PASS turn ordering across trade settlement, construction, transport, and major rebellion');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
