'use strict';
const assert = require('node:assert/strict');
const {battleCase} = require('../r20-battle-fixture.cjs');

const run = battleCase('r92-origin', async page => {
  const evidence = await page.evaluate(async () => {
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
    runRebelAI();
    const planned = snapshot();
    await nextTurn();
    const arrival = snapshot();
    const count = rebel._siegeTurnCount;
    await nextTurn();
    const following = snapshot();
    const nextCount = rebel._siegeTurnCount;
    await nextTurn();
    return {newborn, planned, arrival, count, following, nextCount, assault:snapshot(), owner:city.fac};
  });
  const {newborn, planned, arrival, count} = evidence;
  assert.equal(newborn.onCity, null);
  assert.equal(newborn.distance, 1);
  assert.equal(newborn.water, false);
  assert.equal(planned.status, 'march');
  assert.equal(planned.path, 1);
  assert.deepEqual(arrival.pos, newborn.pos);
  assert.equal(arrival.status, 'siege');
  assert.equal(arrival.target, 'chengdu');
  assert.equal(count, 1);
  assert.equal(arrival.troops, newborn.troops);
  assert.equal(evidence.nextCount, 2);
  assert.equal(evidence.following.status, 'siege');
  assert.equal(evidence.following.troops, newborn.troops);
  assert.equal(evidence.owner, 'rebel');
  assert.equal(evidence.assault.status, 'garrison');
  assert.equal(evidence.assault.onCity, 'chengdu');
  assert.equal(evidence.assault.target, null);
});
module.exports = {run};
