'use strict';

const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

const run = battleCase('r139-strategy', async page => {
  await page.evaluate(() => {
    const { army, stage, field, at } = battleFixture;
    const eq = (actual, expected, label) => {
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        throw Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
      }
    };

    // White-box scenario staging. AI executes its actual orders on the live map.
    const fid = 'shu', city = G.cities.chengdu, fac = G.factions[fid];
    const target = G.cities.xuchang;
    G.diplo['shu-wei'].status = G.diplo['wei-shu'].status = 'enemy';
    const name = G.generals[fid][0].name;
    const pos = { col: CITY_MAP[city.id].q, row: CITY_MAP[city.id].r };
    const order = { _aiRole: 'attack', _aiTarget: target.id };
    const moving = army(fid, name, 2000, { ...order, pos, status: 'halt' });
    const toward = hexNeighbors(...at(pos))[0];
    stage(moving);
    G.turn = 12;
    moving._aiHaltTurn = 3;
    aiExecuteOrders(fid);
    eq([moving._aiRole, moving._aiTarget, moving._aiHaltTurn, moving._aiCooldownTarget,
      moving._aiCooldownUntil, fac._aiTargetCooldowns[target.id], moving.hexPath.length],
    [null, null, undefined, target.id, 27, 18, 0], 'nine-turn deadlock releases the unit');

    const blocked = army(fid, name, 2000, { ...order, pos, hexPath: [toward], movePath: [target.id] });
    stage(blocked);
    for (let attempt = 1; attempt <= 3; attempt++) {
      // Recreate the engine's blocked-march input for each turn.
      blocked.hexPath = [toward];
      blocked.movePath = [target.id];
      aiExecuteOrders(fid);
      eq([blocked.hexPath.length, blocked.movePath.length], [0, 0], 'blocked route cleared');
      eq([blocked._aiRole, blocked._aiTarget, blocked._aiBlockedCount],
        attempt < 3 ? ['attack', target.id, attempt] : ['idle', null, undefined],
        'consecutive blockage ' + attempt);
    }

    // Sparse map metadata in restored/scenario state should not write bogus orders.
    const missing = { id: 'r139-unmapped', fac: 'wei' };
    G.cities[missing.id] = missing;
    try {
      const displaced = [
        army(fid, name, 2000, { ...order, _aiTarget: missing.id }),
        army(fid, name, 2000, { ...order, _aiTarget: missing.id, hexPath: [field] }),
        army(fid, name, 2000, { _aiRole: 'defend', _aiTarget: missing.id }),
      ];
      missing.fac = fid;
      stage(displaced[2]);
      aiExecuteOrders(fid);
      eq([displaced[2]._aiRole, displaced[2]._aiTarget, displaced[2].hexPath.length],
        ['defend', missing.id, 0], 'unmapped defence target receives no movement');
      missing.fac = 'wei';
      stage(...displaced.slice(0, 2));
      aiExecuteOrders(fid);
      eq(displaced.slice(0, 2).map(u => [u.status, u._aiTarget, u.hexPath.length]),
        [['halt', missing.id, 0], ['halt', missing.id, 1]], 'unmapped attack target receives no movement');
    } finally {
      delete G.cities[missing.id];
    }

    // Expansion uses the actual recruitment price and material contract.
    const guard = army(fid, name, 2000, { pos, status: 'garrison' });
    stage(guard);
    const sq = guard.squads[0], expansion = 2000;
    const materials = calcSlotMatCost(sq.type, expansion);
    const price = calcRecruitCost(fid, city.id, expansion, TROOP_TYPES[sq.type].costMult);
    const keys = Object.keys(materials);
    eq(keys.length > 0, true, 'expansion fixture needs supplies');
    fac.res.gold = price + 100;
    fac._aiBudget = { military: price + 100 };
    for (const key of keys) fac.res[key] = materials[key] + 100;
    const skimmed = keys.find(key => materials[key] > 0);
    eq(!!skimmed, true, 'one necessary material');
    fac.res[skimmed] = materials[skimmed] - 1;
    const cityState = () => [city.pop, city.popQuality, city.morale];
    const snapshot = () => [cityState(), fac.res.gold, fac._aiBudget.military,
      keys.map(key => fac.res[key]), sq.troops, sq.maxTroops, guard.mobilizingTurns];
    const shortage = snapshot();
    aiDoExpand(fid);
    eq(snapshot(), shortage, 'material shortage leaves army and city economy intact');
    fac.res[skimmed] = materials[skimmed] + 100;
    const before = snapshot();
    aiDoExpand(fid);
    eq(snapshot().slice(1), [100, 100, keys.map(() => 100), 4000, 4000, 1],
      'expansion charges resources and readies the extra soldiers');
    eq([city.pop === before[0][0], city.popQuality < before[0][1], city.morale < before[0][2],
      guard._apRemaining, isUnitMustering(guard)], [true, true, true, 0, false],
    'military expansion lowers city quality and morale and consumes readiness');
    // Sparse scenario fixture uses actual road edges. A missing neighboring city is not traversable.
    const cities = G.cities;
    const border = ROAD_ADJ[city.id].find(id => CITY_MAP[id] && ROAD_ADJ[id]?.some(next =>
      next !== city.id && !ROAD_ADJ[city.id].includes(next) && CITY_MAP[next]));
    eq(!!border, true, 'road fixture has a frontier');
    const behind = ROAD_ADJ[border].find(id =>
      id !== city.id && !ROAD_ADJ[city.id].includes(id) && CITY_MAP[id]);
    try {
      G.cities = {
        [city.id]: city,
        [border]: { id: border, fac: 'rebel' },
        [behind]: { id: behind, fac: 'rebel' },
      };
      eq([...aiFrontierEnemyCities(fid)].sort(), [border, behind].sort(), 'rebel chain remains visible');
      G.cities[border].fac = 'wei';
      eq([...aiFrontierEnemyCities(fid)], [border], 'enemy frontier does not expose cities behind it');
      delete G.cities[border];
      eq([...aiFrontierEnemyCities(fid)], [], 'missing road node cannot expose deeper cities');
    } finally {
      G.cities = cities;
    }

    // A ready veteran entry takes priority over a paid levy and absorbs only ready matching auxiliaries.
    const veteran = G.generals[fid].find(g => g.name !== name);
    eq(!!veteran, true, 'available veteran commander');
    for (const owned of Object.values(G.cities).filter(c => c.fac === fid)) owned.billetPool = [];
    const entry = (id, troops, level, readyTurn, genName) =>
      ({ id, type: 'heavy', troops, maxTroops: troops, level, readyTurn, genName });
    city.billetPool = [
      entry('veteran', 1000, 4, G.turn, veteran.name),
      entry('auxiliary', 500, 2, G.turn),
      entry('later', 500, 2, G.turn + 1),
    ];
    fac._aiPlan = { targets: [] };
    const treasury = JSON.stringify(fac.res);
    const budget = fac._aiBudget.military;
    aiDoRecruit(fid);
    const redeployed = G.units.find(u => u !== guard);
    eq([G.units.length, redeployed?.squads[0]?.genName, redeployed?.squads[0]?.troops,
      redeployed?.level, redeployed?.mobilizingTurns, city.billetPool.map(e => e.id),
      getRetainers(veteran.name), JSON.stringify(fac.res), fac._aiBudget.military],
    [2, veteran.name, 1500, 2, 2, ['later'], 1000, treasury, budget],
    'veteran reactivation leaves the next-turn entry and spends no levy resources');
    eq(getRedeployBaseLevel([]), 1, 'empty veteran pool has the default base level');
  });
});

module.exports = { run };
