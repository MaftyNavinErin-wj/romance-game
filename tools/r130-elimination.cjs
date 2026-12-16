'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

const dischargeOrders = battleCase('r130-elimination-queued-orders', async page => {
  const result = await page.evaluate(() => {
    const fid = 'shu';
    const ruler = getFactionRuler(fid);
    const city = G.cities.chengdu;
    const { army, stage } = battleFixture;
    const besiege = (cityId, general) => {
      const { q, r } = CITY_MAP[cityId];
      const pos = hexNeighbors(q, r).find(p => !isWaterHex(p.col, p.row));
      return army('wei', general, 2000, { pos, status: 'siege', siegeTarget: cityId });
    };
    const abandoned = besiege(city.id, '张辽');
    const promoted = besiege('jianye', '曹仁');
    const following = besiege('wuchang', '夏侯惇');
    const dispersed = army(fid, '魏延', 1000);
    const opponent = army('wu', '陆逊', 1000);
    stage(abandoned, promoted, following, dispersed, opponent);
    G.generals[fid] = G.generals[fid].filter(g => g.name === ruler);
    for (const enemy of [fid, 'wu']) {
      G.diplo[`wei-${enemy}`].status = G.diplo[`${enemy}-wei`].status = 'enemy';
    }

    queueSiegeArrival(abandoned.id, city.id);
    queueSiegeArrival(dispersed.id, 'jianye');
    queueSiegeArrival(promoted.id, 'jianye');
    queueSiegeArrival(following.id, 'wuchang');
    const arrivalOpened = _checkSiegeArrival();
    _pendingBattleConfirms = [
      { nodeLabel: 'abandoned city', siegeCity: city, playerSide: [abandoned], enemySide: [] },
      { nodeLabel: 'dispersed unit', playerSide: [promoted], enemySide: [dispersed] },
      { nodeLabel: 'surviving units', playerSide: [following], enemySide: [opponent] },
    ];
    const convoy = (from, to, fac) => ({ from, to, fac, amount: 500, turnsLeft: 2, totalTurns: 2 });
    G.transfers = [
      convoy(city.id, 'ziyang', fid),
      convoy(city.id, 'ziyang', undefined),
      convoy('xuchang', 'luoyang', 'wei'),
      convoy('jianye', 'wuchang', undefined),
    ];
    G._pendingSiegeAftermath = [city.id, 'xuchang'];
    G._pendingPrisoners = [
      { name: ruler, capturerFid: 'wei' },
      { name: '夏侯渊', capturerFid: fid },
      { name: '吕蒙', capturerFid: 'wei' },
    ];

    killGen(ruler, null, { trigger: 'natural_age' });
    const persistent = () => ({
      eliminated: G.factions[fid]._eliminated,
      transfers: G.transfers.map(t => [t.from, t.to, t.fac ?? null]),
      arrivals: [_pendingSiegeArrival, ...(_pendingSiegeArrival?.following ?? [])]
        .map(item => item && [item.unitId, item.cityId]),
      aftermath: G._pendingSiegeAftermath,
      prisoners: G._pendingPrisoners,
    });
    const before = persistent();
    const confirms = _pendingBattleConfirms.map(c => c.nodeLabel);
    const cancelledPopup = !document.getElementById('siegeArrivalModal');
    const force = G.units.find(u => u.id === abandoned.id);
    const abandonedSiege = [force.status, force.siegeTarget, getUnitTroops(force)];
    _deserializeG(_serializeG());
    const after = persistent();
    const aftermathPopup = document.getElementById('genericModal').dataset.siegeAftermath;
    closeModal();
    const nextArrival = _checkSiegeArrival();
    return { before, after, confirms, arrivalOpened, cancelledPopup, abandonedSiege, aftermathPopup,
      nextArrival, expectedArrivals: [[promoted.id, 'jianye'], [following.id, 'wuchang']] };
  });
  assert.equal(result.arrivalOpened, true);
  assert.equal(result.cancelledPopup, true);
  assert.deepEqual(result.abandonedSiege, ['halt', null, 2000]);
  assert.deepEqual(result.confirms, ['surviving units']);
  assert.deepEqual(result.before, {
    eliminated: true,
    transfers: [['xuchang', 'luoyang', 'wei'], ['jianye', 'wuchang', null]],
    arrivals: result.expectedArrivals,
    aftermath: ['xuchang'],
    prisoners: [{ name: '吕蒙', capturerFid: 'wei' }],
  });
  assert.deepEqual(result.after, result.before);
  assert.equal(result.aftermathPopup, 'xuchang');
  assert.equal(result.nextArrival, true);
});

const cancelOffer = kind => battleCase(`r130-elimination-active-${kind}`, async page => {
  const result = await page.evaluate(kind => {
    const fid = 'shu';
    const ruler = getFactionRuler(fid);
    const player = G.playerFac;
    const modal = document.getElementById('genericModal');
    if (kind === 'peace') {
      showDiploSueForPeace({ from: fid, to: player });
      _pendingVassalOffer = { vassal: 'wu', suzerain: player };
    } else {
      showDiploVassal({ vassal: fid, suzerain: player });
      _pendingPeaceOffer = { from: 'wu', to: player };
    }
    const oldAnswer = modal.querySelector('#genericModalBody button');
    const opened = [modal.style.display, modal.dataset[`${kind}Offer`]];
    // Older saves can carry a single city rather than an aftermath queue.
    G._pendingSiegeAftermath = 'chengdu';
    G.generals[fid] = G.generals[fid].filter(g => g.name === ruler);
    killGen(ruler, null, { trigger: 'natural_age' });
    const cancelled = [modal.style.display, modal.dataset[`${kind}Offer`] ?? null,
      kind === 'peace' ? _activePeaceOffer : _activeVassalOffer, G._pendingSiegeAftermath];
    _deserializeG(_serializeG());
    oldAnswer.click();
    const retained = [modal.style.display, modal.dataset.peaceOffer ?? null, modal.dataset.vassalOffer ?? null];
    const deadDiplomacy = Object.keys(G.diplo).filter(key => key.split('-').includes(fid));
    return { opened, cancelled, retained, deadDiplomacy };
  }, kind);
  assert.deepEqual(result.opened, ['flex', 'shu']);
  assert.deepEqual(result.cancelled, ['none', null, null, null]);
  assert.deepEqual(result.retained, kind === 'peace' ? ['flex', null, 'wu'] : ['flex', 'wu', null]);
  assert.deepEqual(result.deadDiplomacy, []);
});

const retreatWithoutHoldings = battleCase('r130-elimination-officers-go-wild', async page => {
  const result = await page.evaluate(() => {
    const fid = 'wu';
    const roster = G.generals[fid];
    const ruler = roster.find(g => g.role === 'ruler');
    const officers = roster.filter(g => g.role !== 'ruler' && !getWildGenDef(g.name)).slice(0, 2);
    const names = officers.map(g => g.name);
    G.generals[fid] = [ruler, ...officers];
    const initialWild = getAllWildGenDefs().filter(g => g.name !== ruler.name).slice(0, 7).map(g => g.name);
    G.wildPool = [...initialWild];
    for (const city of Object.values(G.cities)) {
      if (city.fac === fid) city.fac = 'wei';
    }
    const remnant = battleFixture.army(fid, officers[0].name, 1000);
    battleFixture.stage(remnant);
    checkElimination(fid);
    const hadArmy = !G.factions[fid]._eliminated;
    remnant.squads[0].troops = 0;
    checkElimination(fid);
    const read = () => ({
      eliminated: G.factions[fid]._eliminated,
      retained: G.generals[fid].map(g => g.name),
      added: G.wildPool.slice(initialWild.length),
      wildDefs: names.map(name => {
        const g = getWildGenDef(name);
        return g && [g.name, g.defectedFrom, g.defectedTurn, g.minTurn];
      }),
      rulerAdded: G.wildPool.includes(ruler.name),
    });
    const before = read();
    _deserializeG(_serializeG());
    return { hadArmy, before, after: read(), names, ruler: ruler.name, turn: G.turn };
  });
  assert.equal(result.hadArmy, true);
  assert.equal(result.names.length, 2);
  assert.deepEqual(result.before, {
    eliminated: true,
    retained: [result.ruler],
    added: [result.names[0]],
    wildDefs: result.names.map(name => [name, 'wu', result.turn, result.turn]),
    rulerAdded: false,
  });
  assert.deepEqual(result.after, result.before);
});

async function run(launch) {
  await dischargeOrders(launch);
  await cancelOffer('peace')(launch);
  await cancelOffer('vassal')(launch);
  await retreatWithoutHoldings(launch);
}

module.exports = { run };
