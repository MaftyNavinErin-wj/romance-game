'use strict';
const assert = require('node:assert/strict');
const {battleCase} = require('../r20-battle-fixture.cjs');

const run = battleCase('r92-assault', async page => {
  const replay = recaptured => page.evaluate(async recaptured => {
    const {stage, roll, army} = battleFixture;
    G.playerFac = G.selFac = 'shu';
    initGame('214');
    sleep = async () => {};
    rollEventsV2 = () => {};
    runAI = async () => {};
    _fastForward = true;
    roll(0.99);
    const city = G.cities.chengdu;
    stage();
    city.garrison = 0;
    city.morale = 30;
    city.minorRebellionCooldown = 0;
    city.majorRebellionCooldown = 10;
    roll(0);
    checkRebellions();
    const rebel = G.units.find(u => u.rebelOrigin === city.id);
    const snapshot = () => ({
      turn: G.turn,
      pos: [rebel.hq, rebel.hr],
      distance: hexDist(rebel.hq, rebel.hr, CITY_MAP[city.id].q, CITY_MAP[city.id].r),
      onCity: getUnitNodeId(rebel),
      water: isUnitOnWater(rebel),
      status: rebel.status,
      troops: getUnitTroops(rebel),
      path: rebel.hexPath.length,
      target: rebel.siegeTarget ?? null,
      inGame: G.units.includes(rebel)
    });
    roll(0.99);
    const newborn = snapshot();
    _triggerMajorRebellion(city);
    const targets = Object.values(G.cities)
      .filter(c => c.fac === 'shu' && c.id !== city.id)
      .map(c => {
        const {q, r} = CITY_MAP[c.id];
        return {city: c, route: hexAstar(rebel.hq, rebel.hr, q, r, 'light')};
      })
      .filter(({route}) => route && route.path.every(step =>
        !isUnitOnWater({hq: step.col, hr: step.row})))
      .sort((a, b) => a.route.path.length - b.route.path.length);
    const target = targets[0].city;
    const targetPos = CITY_MAP[target.id];
    const walk = [];
    for (const step of targets[0].route.path.slice(1)) {
      const choices = hexNeighbors(rebel.hq, rebel.hr)
        .filter(n => getHexMoveCost(n.col, n.row, 'light') < 999);
      const index = choices.findIndex(n => n.col === step.col && n.row === step.row);
      if (index < 0) throw Error('route no longer follows legal neighboring tiles');
      roll((index + 0.5) / choices.length);
      await nextTurn();
      walk.push(snapshot());
    }
    const guard = army('shu', '张飞', 950, {
      pos: {col: targetPos.q, row: targetPos.r}, status: 'garrison'
    });
    stage(rebel, guard);
    target.garrison = 0;
    if (recaptured) {
      const capture = army('shu', '\u5173\u7fbd', 12000, {
        pos: {col: newborn.pos[0], row: newborn.pos[1]}, status: 'siege', siegeTarget: city.id
      });
      G.units.push(capture);
      const recapture = resolveSiegeBattle([capture], [], city, city.name);
      if (!recapture.atkWins || city.fac !== 'shu') throw Error('Chengdu recapture failed');
      G.units = G.units.filter(u => u !== capture);
    }
    roll(0.75);
    const siege = [];
    const contact = [];
    const resolveSiege = resolveSiegeBattle;
    resolveSiegeBattle = (...args) => {
      const before = getUnitTroops(rebel);
      const report = resolveSiege(...args);
      contact.push(['siege', G.turn, report.atkWins, before, getUnitTroops(rebel)]);
      return report;
    };
    const aiInitiate = aiInitiateBattle;
    aiInitiateBattle = (...args) => {
      const resolved = aiInitiate(...args);
      contact.push(['field', G.turn, args[0].id, resolved]);
      return resolved;
    };
    for (let i = 0; i < 2; i++) {
      await nextTurn();
      siege.push({rebel: snapshot(), count: rebel._siegeTurnCount});
    }
    resolveSiegeBattle = resolveSiege;
    aiInitiateBattle = aiInitiate;
    return {walk, siege, contact};
  }, recaptured);
  for (const recaptured of [true,false]) {
    const evidence = await replay(recaptured);
    console.log(JSON.stringify(evidence));
    const arrival = evidence.walk.at(-1);
    assert.equal(arrival.status, 'siege');
    assert.equal(arrival.target, 'luocheng');
    const assaultTurn = arrival.turn + 2;
    assert.equal(evidence.siege[0].count, 2);
    assert.equal(evidence.siege[0].rebel.troops, 1560);
    assert.deepEqual(evidence.contact, [['siege', assaultTurn, false, 1560, 655]]);
    const survivor = evidence.siege[1].rebel;
    assert.equal(survivor.inGame, true);
    assert.equal(survivor.status, recaptured ? 'halt' : 'garrison');
    assert.equal(survivor.onCity, recaptured ? null : 'chengdu');
    assert.equal(survivor.troops, 655);
  }
});
module.exports = {run};
