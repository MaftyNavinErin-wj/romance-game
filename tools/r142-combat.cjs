'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

const run = battleCase('r142-combat', async page => {
  const march = await page.evaluate(() => {
    const { army, stage, at, field } = battleFixture;
    const [next, other] = hexNeighbors(...at(field));
    const traveler = army('wei', '曹操', 3000);
    const defender = army('shu', '魏延', 3000, { pos: next });
    stage(traveler, defender);
    traveler._marchTarget = { ...next, unitId: defender.id, fac: defender.fac };
    defender.fac = traveler.fac;
    const changed = getMarchTargetInvalidReason(traveler, next);
    traveler._apRemaining = 0;
    const exhausted = issueUnitMove(traveler, ...at(other));
    const ally = army('shu', '赵云', 3000, { pos: next });
    const ai = army('shu', '魏延', 3000, { status: 'march', hexPath: [next, other] });
    stage(ai, ally);
    processUnitMovement();
    const crossed = ai.hq === other.col && ai.hr === other.row;
    const offCity = army('wei', '曹操', 3000, { status: 'garrison' });
    stage(offCity);
    const offCityMove = issueUnitMove(offCity, ...at(other));
    const city = G.cities.xuchang;
    const originalOwner = city.fac;
    const { q, r } = CITY_MAP.xuchang;
    const gate = hexNeighbors(q, r).find(p => !HEX_CITY[hkey(...at(p))] &&
      !isWaterHex(...at(p)) && getHexMoveCost(...at(p), 'heavy') < 999);
    const runner = army('wei', '曹操', 3000, {
      pos: gate, status: 'march', hexPath: [{ col: q, row: r }], movePath: [],
    });
    stage(runner);
    city.fac = 'none';
    try {
      processUnitMovement();
      return { changed, exhausted, crossed, offCityMove, unownedArrival: [
        runner.hq === q && runner.hr === r, runner.status, !!runner._arrivedThisTurn,
      ] };
    } finally {
      city.fac = originalOwner;
    }
  });
  assert.deepEqual(march, {
    changed: '目标部队已非原敌对目标', exhausted: false, crossed: true, offCityMove: true, unownedArrival: [true, 'halt', false],
  });

  const combat = await page.evaluate(() => {
    const { army, stage, tile, at, field, roll } = battleFixture;
    const forest = tile('forest');
    const ambusher = army('wei', '曹操', 1000, { pos: forest, status: 'ambush' });
    const victim = army('shu', '魏延', 30000, { pos: hexNeighbors(...at(forest))[0] });
    stage(ambusher, victim);
    roll(.99, .5);
    const ambush = resolveAmbush([ambusher], [victim], 'forest', false);
    const han = army('wu', '韩当', 30000, { pos: field });
    const enemy = army('shu', '赵云', 1000, { pos: hexNeighbors(...at(field))[0] });
    stage(han, enemy);
    delete G.genWinCount;
    roll(.5);
    const battle = resolveBattle([han], [enemy], 'plain');
    return { ambushHit: ambush.ambushHit, ambushWins: ambush.ambushWins,
      hanWon: battle.atkWins, wins: G.genWinCount['韩当'] };
  });
  assert.deepEqual(combat, { ambushHit: false, ambushWins: false, hanWon: true, wins: 1 });

  const settlement = await page.evaluate(() => {
    const { army, stage, field, tile, at, roll } = battleFixture;
    const neighbor = hexNeighbors(...at(field))[0];
    const raider = army('wei', '曹操', 1000, { pos: neighbor });
    const camper = army('shu', '魏延', 30000, { status: 'camp' });
    stage(raider, camper);
    roll(.5);
    const camp = resolveCampBattle([raider], [camper], 'assault', '野外', false);
    const city = G.cities.chengdu;
    const oldGarrison = city.garrison;
    const { q, r } = CITY_MAP.chengdu;
    // White-box: preserve a queued siege after its attacker is now on water.
    const attacker = army('wei', '曹操', 9999, { pos: tile('water'), status: 'halt' });
    const defender = army('shu', '赵云', 9999, { pos: { col: q, row: r }, status: 'garrison' });
    stage(attacker, defender);
    const conf = { playerSide: [attacker], enemySide: [defender], nodeLabel: city.name,
      siegeBattle: true, siegeCity: city, siegeDefFac: city.fac, siegeAggressor: attacker };
    autoResolvePendingBattle(conf);
    return { campWon: !camp.atkWins, campStatus: camper.status, campStayed: camper.hq === field.col && camper.hr === field.row,
      waterSiegeReports: _battleReports.length, garrisonUnchanged: city.garrison === oldGarrison };
  });
  assert.deepEqual(settlement, { campWon: true, campStatus: 'camp', campStayed: true,
    waterSiegeReports: 0, garrisonUnchanged: true });

  const retreat = await page.evaluate(() => {
    const { army, stage, field, at, roll } = battleFixture;
    const nearby = hexNeighbors(...at(field))[0];
    const attacker = army('wei', '曹操', 30000, { pos: nearby });
    const defender = army('shu', '魏延', 2200, { status: 'siege',
      siegeTarget: 'xuchang', _siegeTurnCount: 4 });
    stage(attacker, defender);
    roll(.01, .5);
    _resolveBattleEngagement([attacker], [defender], '野外');
    return { noBattleReport: _battleReports.length === 0, cleared: defender.siegeTarget === null &&
      defender._siegeTurnCount === 0, moved: defender.hq !== field.col || defender.hr !== field.row };
  });
  assert.deepEqual(retreat, { noBattleReport: true, cleared: true, moved: true });

  const billet = await page.evaluate(() => {
    const { army, stage } = battleFixture;
    const city = G.cities.xuchang;
    const cityDef = CITY_MAP.xuchang;
    const far = Object.keys(HEX_TERRAIN).map(hparse).find(({ col, row }) =>
      hexDist(col, row, cityDef.q, cityDef.r) > 10 && getHexMoveCost(col, row, 'heavy') < 999);
    const u = army('wei', '曹操', 3000, { pos: far });
    stage(u);
    city.billetPool = [];
    billetUnit(u.id);
    const expected = Math.ceil((hexDist(far.col, far.row, cityDef.q, cityDef.r) - 5) / 5);
    const rendersTravel = document.getElementById('genericModalBody').textContent.includes('行程' + expected + '旬');
    _confirmBillet(u.id, city.id);
    return { rendersTravel, expected, timers: city.billetPool.map(p => p.readyTurn - G.turn),
      remainingUnits: G.units.length };
  });
  assert.ok(billet.rendersTravel);
  assert.ok(billet.timers.length);
  assert.ok(billet.timers.every(turns => turns === billet.expected));
  assert.equal(billet.remainingUnits, 0);
});

module.exports = { run };
