'use strict';

const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

const run = battleCase('r142-ai', async page => {
  await page.evaluate(() => {
    const { army, stage, roll } = battleFixture;
    const eq = (actual, expected, label) => {
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        throw Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
      }
    };
    const fid = 'shu', foe = 'wei';
    const fac = G.factions[fid], city = G.cities.chengdu;
    const name = G.generals[fid][0].name;
    const enemy = G.generals[foe][0].name;
    const pos = { col: CITY_MAP[city.id].q, row: CITY_MAP[city.id].r };
    G.diplo['shu-wei'].status = G.diplo['wei-shu'].status = 'enemy';
    G.turn = 20;
    roll(0.5);

    // A road-connected enemy town can exist in state while lacking map metadata.
    // The target filter and scoring must leave the army idle, without a bogus order.
    const missing = 'r142-unmapped';
    const oldCities = G.cities, oldRoad = ROAD_ADJ[city.id], oldFog = G.fog[fid];
    try {
      G.cities = { [city.id]: city, [missing]: { id: missing, fac: foe, pop: 50000 } };
      ROAD_ADJ[city.id] = [missing];
      G.fog[fid] = {};
      const unit = army(fid, name, 2000, { pos, status: 'garrison' });
      stage(unit);
      fac._aiPlan = { targets: [], lastReviewTurn: 0 };
      aiSelectTargets(fid);
      eq([unit._aiRole, unit._aiTarget, unit.hexPath, fac._aiPlan.targets],
        ['idle', null, [], []], 'unmapped hostile town gets no attack order');

      // Recruitment ignores defensive demand at an unmapped town.
      unit._aiRole = 'defend';
      unit._aiTarget = missing;
      fac._aiBudget = { military: 100000 };
      for (const key of ['gold', 'iron', 'wood', 'horses']) fac.res[key] = 100000;
      city.billetPool = [];
      const available = aiGetAvailableGens(fid);
      eq(available.length > 0, true, 'recruitment has idle officers');
      for (const gen of available) {
        gen.apt = Object.fromEntries(Object.keys(TROOP_TYPES).map(type => [type, 'C']));
      }
      // Use a normal city with no elite recruitment option here, so every
      // all-C officer has to use the below-B fallback.
      const recruitCity = Object.values(oldCities).find(c => CITY_MAP[c.id] &&
        !Object.values(TROOP_TYPES).some(type => type.elite && type.homeCity === c.id));
      const candidate = { ...recruitCity, fac: fid, billetPool: [], recruitedThisTurn: false };
      G.cities = { [candidate.id]: candidate };
      aiDoRecruit(fid);
      eq([G.units.length, G.units[1]?.squads.every(s => !TROOP_TYPES[s.type].elite),
        G.units[1]?.mobilizingTurns, candidate.recruitedThisTurn],
      [2, true, 1, true], 'all-C officers levy regular troops using the aptitude fallback');
    } finally {
      G.cities = oldCities;
      ROAD_ADJ[city.id] = oldRoad;
      G.fog[fid] = oldFog;
    }

    // The same city-hex contact stays valid even when no defender leaves.
    const front = hexNeighbors(pos.col, pos.row).find(p =>
      !isWaterHex(p.col, p.row) && getHexMoveCost(p.col, p.row, 'heavy') < 999);
    const guard = army(fid, name, 10000, { pos, status: 'garrison' });
    const besieger = army(foe, enemy, 700, { pos: front, status: 'siege', siegeTarget: city.id });
    stage(guard, besieger);
    aiDefenderDecision(fid);
    eq([hexDist(guard.hq, guard.hr, pos.col, pos.row), G.logs.some(entry => JSON.stringify(entry).includes('迎击围城军'))],
      [0, true], 'overwhelming defence fights from the city and logs the action');

    _aiBattleProcessedThisTurn.clear();
    _pendingBattleConfirms.length=0;
    _currentBattleConfirm=null;
    city.siegeDecay=.8;
    const weak=army(fid,'魏延',3500,{pos,status:'garrison'});
    const strong=army(foe,'张辽',4200,{pos:front,status:'siege',siegeTarget:city.id});
    const occupied=hexNeighbors(pos.col,pos.row).filter(p=>p.col!==front.col||p.row!==front.row)
      .filter(p=>unitsContact({hq:p.col,hr:p.row},strong)&&!isWaterHex(p.col,p.row))
      .map((p,i)=>army(fid,['赵云','马超'][i],1200,{pos:p}));
    stage(weak,strong,...occupied);
    // 24 of 80 estimates favor the outnumbered defenders. Keep the noise term neutral.
    const estimates=Array.from({length:80},(_,i)=>i<24?[.99,.01]:[.01,.99]).flat();
    roll(...estimates,.5);
    const wr=fuzzyEstimateWinRate([weak],[strong],fid);
    eq(wr>=.2&&wr<=.5,true,'weak guard win rate '+wr);
    roll(...estimates,.5);
    _fastForward=true;
    try{aiDefenderDecision(fid);}finally{_fastForward=false;}
    eq([getUnitNodeId(weak),_pendingBattleConfirms.length,
      G.logs.some(entry=>JSON.stringify(entry).includes('迎击围城军'))],
    [city.id,1,true],'blocked exits retain the guard in the city');
  });
});

module.exports = { run };
