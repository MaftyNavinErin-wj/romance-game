'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

const run = battleCase('r139-combat', async page => {
  const pursuit = await page.evaluate(() => {
    const { army, stage, at, field, tile, roll } = battleFixture;
    const outcomes = [];
    // White-box: supply the retreat destination and outcome to isolate pursuit settlement.
    for (const origin of [field, tile('water', p =>
      hexNeighbors(...at(p)).filter(n => isWaterHex(...at(n))).length >= 2)]) {
      if (!origin) throw Error('Missing river retreat fixture');
      const water = isWaterHex(...at(origin));
      const [near, destination] = hexNeighbors(...at(origin)).filter(p =>
        isWaterHex(...at(p)) === water && !HEX_CITY[hkey(...at(p))]);
      const fleeing = army('wei', '曹操', 2000, { pos: origin });
      const chaser = army('shu', '魏延', 8000, { pos: near });
      stage(fleeing, chaser);
      roll(.5);
      const fresh = calcPursuitLoss([fleeing], [chaser]);
      fleeing._apRemaining = 0;
      const fatigued = calcPursuitLoss([fleeing], [chaser]);
      doRetreat([fleeing], [chaser], 'partial', { destinations: new Map([[fleeing, destination]]) });
      outcomes.push({
        fresh, fatigued, moved: fleeing.hq === destination.col && fleeing.hr === destination.row,
        advanced: chaser.hq === origin.col && chaser.hr === origin.row,
        troops: getUnitTroops(fleeing), morale: fleeing.squads[0].morale, status: fleeing.status,
      });
    }
    // A sea boundary is impassable even when a supplied retreat vacates it.
    const sea = field;
    const seaKey = hkey(...at(sea));
    const priorTerrain = HEX_TERRAIN[seaKey];
    const [near, destination] = hexNeighbors(...at(sea)).filter(n =>
      getHexMoveCost(...at(n), 'heavy') < 999 && !HEX_CITY[hkey(...at(n))]);
    const fleeing = army('wei', '曹操', 2000, { pos: sea });
    const chaser = army('shu', '魏延', 8000, { pos: near });
    stage(fleeing, chaser);
    // Substitute the vacated tile's terrain to reach the coastal-water guard.
    HEX_TERRAIN[seaKey] = 'coastal_water';
    try {
      doRetreat([fleeing], [chaser], 'full', { destinations: new Map([[fleeing, destination]]) });
    } finally {
      HEX_TERRAIN[seaKey] = priorTerrain;
    }
    return { outcomes, seaBlocked: chaser.hq === near.col && chaser.hr === near.row };
  });
  assert.equal(pursuit.seaBlocked, true);
  for (const result of pursuit.outcomes) {
    assert.ok(result.fatigued > result.fresh);
    assert.deepEqual(result, {
      fresh: result.fresh, fatigued: result.fatigued, moved: true, advanced: true,
      troops: 2000 - result.fatigued, morale: 72, status: 'halt',
    });
  }

  const arrivals = await page.evaluate(() => {
    const { army, stage, at, field } = battleFixture;
    const { q, r } = CITY_MAP.xuchang;
    const city = { col: q, row: r };
    const gate = hexNeighbors(q, r).find(p => !HEX_CITY[hkey(...at(p))] &&
      !isWaterHex(...at(p)) && getHexMoveCost(...at(p), 'heavy') < 999);
    // White-box: a hex-only route exercises the path exhaustion fallback.
    return [[gate, city], [field, hexNeighbors(...at(field))[0]]].map(([pos, dest]) => {
      const traveler = army('wei', '曹操', 2200, { pos, status: 'march', hexPath: [dest], movePath: [] });
      stage(traveler);
      processUnitMovement();
      return [traveler.hq === dest.col && traveler.hr === dest.row,
        traveler.status, !!traveler._arrivedThisTurn, traveler.movePath];
    });
  });
  assert.deepEqual(arrivals, [[true, 'garrison', true, ['xuchang']], [true, 'halt', false, []]]);

  const siege = await page.evaluate(() => {
    const { army, stage, at, roll } = battleFixture;
    const city = G.cities.chengdu;
    const { q, r } = CITY_MAP.chengdu;
    const gate = hexNeighbors(q, r).find(p => !HEX_CITY[hkey(...at(p))] &&
      !isWaterHex(...at(p)) && getHexMoveCost(...at(p), 'heavy') < 999);
    // White-box: queue equivalent confirmations directly and exercise actual settlement.
    return [false, true].map(attackWins => {
      const attacker = army('wei', '曹操', attackWins ? 48000 : 1600,
        { pos: gate, status: 'siege', siegeTarget: city.id, _siegeTurnCount: 3 });
      const defender = army('shu', '魏延', attackWins ? 1800 : 36000,
        { pos: { col: q, row: r }, status: 'garrison' });
      city.garrison = attackWins ? 0 : 1800;
      stage(attacker, defender);
      roll(.5);
      const conf = {
        playerSide: [attacker], enemySide: [defender], nodeLabel: city.name,
        siegeBattle: true, siegeCity: city, siegeDefFac: 'wu', playerIsAttacker: true,
        siegeAggressor: attacker,
      };
      autoResolvePendingBattle(conf);
      const stale = [_battleReports.length, city.fac, getUnitTroops(attacker), getUnitTroops(defender)];
      conf.siegeDefFac = 'shu';
      autoResolvePendingBattle(conf);
      const [report] = _battleReports;
      return {
        stale, reports: _battleReports.length, city: city.fac,
        type: report?.type, win: report?.atkWins, playerAttacker: report?.playerWasAttacker,
        participant: report?._atkUnitIds.includes(attacker.id) && report?._defUnitIds.includes(defender.id),
        attackerRemainsBesieging: G.units.includes(attacker) && attacker.status === 'siege',
      };
    });
  });
  assert.deepEqual(siege, [
    { stale: [0, 'shu', 1600, 36000], reports: 1, city: 'shu', type: 'siege',
      win: false, playerAttacker: true, participant: true, attackerRemainsBesieging: false },
    { stale: [0, 'shu', 48000, 1800], reports: 1, city: 'wei', type: 'siege',
      win: true, playerAttacker: true, participant: true, attackerRemainsBesieging: false },
  ]);
});

module.exports = { run };
