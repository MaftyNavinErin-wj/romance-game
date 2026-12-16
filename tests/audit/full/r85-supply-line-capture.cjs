'use strict';

const assert = require('node:assert/strict');
const { start214ShuDirect } = require('../../visual_common');

async function run(launch) {
  const { browser, page } = await launch('r85-supply-line-capture');
  try {
    await start214ShuDirect(page);
    const cases = await page.evaluate(() => {
      const results = [];
      for (const action of ['keep', 'cancel', 'capture']) {
        G.playerFac = G.selFac = 'shu';
        initGame('214');
        const receiver = G.cities.chengdu;
        const owned = Object.values(G.cities).filter(c => c.fac === 'shu' && c !== receiver);
        const donor = owned.find(c => cityDist(c.id, receiver.id) === 2);
        const alternate = owned.find(c => c !== donor && cityDist(c.id, receiver.id) === 1);
        if (!donor || !alternate) throw Error('Missing original and fallback grain routes');

        G.units = [];
        G.resupplyOn = true;
        for (const general of ['诸葛亮', '李严', '蒋琬']) delete G.genPost[general];
        for (const city of [...owned, receiver]) {
          Object.assign(city, { storage: 0, transferCD: 0, pop: 100000, popQuality: 100, morale: 80,
            garrison: 0, tags: [], buildings: {}, billetPool: [], base: { ...city.base, food: 0 } });
        }
        Object.assign(donor, { storage: 1000000, garrison: 50 });
        donor.base.food = 1000;
        alternate.storage = 10000;
        alternate.base.food = 1000;

        const click = (scope, handler) => {
          const button = document.querySelector(scope + ' [onclick="' + handler + '"]');
          if (!button || !button.onclick) throw Error('Missing working control: ' + handler);
          button.click();
        };
        const cancel = () => click('#supplyLinePanel', "cancelSupplyLine('chengdu')");
        const read = () => ({
          source: [donor.id, donor.fac, donor.storage, donor.transferCD],
          alternate: [alternate.id, alternate.fac, alternate.storage, alternate.transferCD],
          target: [receiver.id, receiver.fac, receiver.storage, getCityFoodTurns(receiver)],
          queue: G.transfers.map(s => [s.from, s.to, s.fac, s.amount, s.turnsLeft]),
          line: G.supplyLines[receiver.id]?.fromId ?? null,
          alertDonor: G.foodAlertCards.find(a => a.cityId === receiver.id)?.donor?.id ?? null,
          alertVisible: !!document.querySelector("#foodAlerts [onclick=\"confirmFAOnce('chengdu')\"]"),
        });

        checkResupply();
        const initial = read();
        const preview = document.querySelector("#foodAlerts [onclick=\"confirmFALong('chengdu')\"]")
          ?.parentElement.parentElement.textContent;
        click('#foodAlerts', "confirmFALong('chengdu')");
        const dispatched = read();
        processTransfers();
        const enRoute = read();
        let battle = null;
        if (action === 'capture') {
          const attacker = createUnit({ fac: 'wei', spawnCityId: 'changan', squads: [
            { genName: '张辽', type: 'heavy', troops: 6500, maxTroops: 6500, morale: 85 },
          ] });
          const { q, r } = CITY_MAP[donor.id];
          const front = hexNeighbors(q, r).find(p => !isWaterHex(p.col, p.row) && !HEX_CITY[hkey(p.col, p.row)]);
          Object.assign(attacker, { hq: front.col, hr: front.row, status: 'siege', siegeTarget: donor.id });
          G.units = [attacker];
          battle = resolveSiegeBattle([attacker], [], donor, donor.name)?.atkWins;
        }
        if (action === 'cancel') cancel();
        const interrupted = read();
        // Remainder of the paid shipment and the rest of the original source's cooldown.
        for (let tick = 0; tick < 5; tick++) {
          processTransfers();
          checkResupply();
        }
        const settled = read();

        // A live replacement route can dispatch from the still-friendly reserve.
        let fallback = null;
        if (action !== 'keep') {
          if (read().alertVisible) {
            click('#foodAlerts', "confirmFAOnce('chengdu')");
            fallback = read();
          }
        }
        results.push({ action, initial, preview, dispatched, enRoute, interrupted, settled, fallback, battle });
      }
      return results;
    });

    for (const c of cases) {
      const [source, , startingStock] = c.initial.source;
      const [alternate, , alternateStock] = c.initial.alternate;
      assert.equal(c.initial.alertDonor, source);
      assert.match(c.preview, /调320石→实收281石，3旬抵达/);
      assert.deepEqual(c.dispatched.source, [source, 'shu', startingStock - 320, 6]);
      assert.deepEqual(c.dispatched.queue, [[source, 'chengdu', 'shu', 281, 3]]);
      assert.deepEqual(c.enRoute.queue, [[source, 'chengdu', 'shu', 281, 2]]);
      assert.deepEqual(c.interrupted.queue, c.enRoute.queue);
      assert.equal(c.settled.target[2], 281);
      assert.ok(c.settled.target[3] < 9);
      if (c.action === 'keep') {
        assert.equal(c.settled.alertVisible, false);
        assert.deepEqual(c.settled.queue, [[source, 'chengdu', 'shu', 281, 3]]);
        assert.equal(c.settled.source[2], startingStock - 640);
      } else {
        assert.deepEqual(c.settled.queue, []);
        assert.equal(c.settled.alternate[2], alternateStock);
        if (c.action === 'cancel') {
          assert.equal(c.settled.source[2], startingStock - 320);
          assert.equal(c.settled.alertDonor, source);
          assert.deepEqual(c.fallback.queue, [[source, 'chengdu', 'shu', 281, 3]]);
          assert.equal(c.fallback.source[2], startingStock - 640);
        } else {
          assert.deepEqual([c.battle, c.settled.source[1]], [true, 'wei']);
          assert.equal(c.settled.source[2], c.interrupted.source[2]);
          assert.equal(c.settled.alertVisible, true);
          assert.deepEqual(c.fallback.queue, [[alternate, 'chengdu', 'shu', 304, 2]]);
          assert.equal(c.fallback.alternate[2], alternateStock - 320);
        }
      }
    }
    console.log(JSON.stringify(cases.map(({ action, dispatched, settled, fallback, battle }) =>
      ({ action, dispatched, settled, fallback, battle }))));
    const captured = cases.find(c => c.action === 'capture');
    assert.equal(captured.settled.alertDonor, captured.initial.alternate[0]);
    assert.equal(captured.settled.alertVisible, true);
    return cases;
  } finally {
    await browser.close();
  }
}

module.exports = { run };
