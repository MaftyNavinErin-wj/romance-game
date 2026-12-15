'use strict';
const assert = require('node:assert/strict');
const {battleCase} = require('../r20-battle-fixture.cjs');

const run = battleCase('r97-defense', async page => {
  const results = await page.evaluate(() => {
    const {army, stage, roll, field, tile} = battleFixture;
    G.playerFac = 'wu';
    G.turn = 20;
    G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
    roll(.5);
    const fac = G.factions.wei;
    const at = id => ({col:CITY_MAP[id].q, row:CITY_MAP[id].r});
    const dist = (p, q) => hexDist(p.col, p.row, q.col, q.row);
    const view = (...units) => {
      G.fog.wei = Object.fromEntries(units.map(u=>[hkey(u.hq,u.hr), FOG_VISIBLE]));
    };
    const terrain = _buildTerritoryMap();
    const passable = ({col,row}) => !HEX_CITY[hkey(col,row)] && !isWaterHex(col,row) &&
      getHexMoveCost(col,row,'light') < 999;
    const cells = Object.keys(terrain).map(hparse).filter(passable);
    const site = distance => cells.find(p => terrain[hkey(p.col,p.row)].cityId === 'xuchang' &&
      dist(p,at('xuchang')) === distance);
    const friendly = (name, pos, state={}) => army('wei',name,3000,{pos,...state});
    const enemy = pos => army('shu','张飞',12000,{pos});
    const order = {_aiRole:'attack',_aiTarget:'chengdu'};
    const leader = '曹操';
    const estimate = fuzzyEstimateWinRate;
    const siegeEstimate = _aiFuzzySiegeWinRate;
    const result = {};
    try {
      const relief = ({threatDistance=5, defenderRate, idleDistance, onlyIdle=false}={}) => {
        const intruder = enemy(site(threatDistance));
        const attacker = friendly(leader,at('xiaopei'),order);
        const idle = idleDistance === undefined ? null : friendly('曹仁',
          cells.find(p=>dist(p,at('xuchang')) === idleDistance),{_aiRole:'idle'});
        const defender = defenderRate === undefined ? null : friendly('夏侯惇',site(1),{status:'camp'});
        fac._aiPlan = {targets:[{cityId:'chengdu',assignedUnits:[attacker.id]}]};
        stage(...[intruder,defender,idle,onlyIdle?null:attacker].filter(Boolean));
        view(intruder);
        fuzzyEstimateWinRate = units => units.includes(attacker) ? .56 :
          units.includes(idle) ? .52 : defenderRate ?? .20;
        aiDefendResponse('wei');
        return [attacker._aiRole, idle?._aiRole, fac._aiPlan.targets[0].assignedUnits.includes(attacker.id)];
      };
      result.urgency = [relief({threatDistance:5}),relief({threatDistance:6})];
      result.winRate = [relief({defenderRate:.49}),relief({defenderRate:.50}),relief({defenderRate:.54})];
      result.range = [relief({idleDistance:20,onlyIdle:true}),relief({idleDistance:21,onlyIdle:true})];
      // Compare cumulative relief with and without an original defender at the city.
      result.cumulative = [relief({idleDistance:10}),relief({idleDistance:10,defenderRate:.20})];

      fuzzyEstimateWinRate = estimate;
      const intruder = enemy(site(5));
      const reserve = friendly('曹仁',at('xiaopei'),{_aiRole:'idle'});
      const strike = friendly(leader,at('xiaopei'),order);
      const candidateRates = [];
      let seed = 97;
      const draws = Array.from({length:161}, () => {
        seed = (Math.imul(seed,1664525)+1013904223)>>>0;
        return seed/2**32;
      });
      draws[160] = .5;
      for (let troops=2000; troops<=24000; troops+=100) {
        reserve.squads[0].troops = reserve.squads[0].maxTroops = troops;
        roll(...draws);
        const rate = estimate([reserve],[intruder],'wei');
        if (rate>=.50 && rate<.55) {
          candidateRates.push(troops,rate);
          break;
        }
      }
      // Only the estimate for the newly assigned reserve should consume a draw sequence.
      let used = 0;
      Math.random = () => draws[used++ % draws.length];
      stage(intruder,reserve,strike);
      view(intruder);
      aiDefendResponse('wei');
      result.realCumulative = [candidateRates,reserve._aiRole,strike._aiRole];
      result.drawCount = used;
      roll(.5);

      const pursuitTarget = tile('plain', p=>dist(p,field)===3 &&
        hexAstar(field.col,field.row,p.col,p.row,'light','wei')?.path.length>1);
      const advance = rate => {
        const foe = enemy(pursuitTarget);
        const unit = friendly(leader,field,order);
        stage(unit,foe);
        view(foe);
        fuzzyEstimateWinRate = () => rate;
        aiExecuteOrders('wei');
        const last = unit.hexPath.at(-1);
        return [unit._aiRole, unit.status, unit._aiHaltTurn ?? null,
          !!last && dist(last,pursuitTarget)===0];
      };
      result.pursuit = [advance(.39),advance(.40),advance(.59)];

      const contact = tile('plain', p=>dist(p,field)===1);
      const engagement = wait => {
        const foe = enemy(contact);
        const unit = friendly(leader,field,{...order,_aiHaltTurn:G.turn-wait,hexPath:[contact]});
        stage(unit,foe);
        view(foe);
        fuzzyEstimateWinRate = () => getAiPersonality('wei').atkThreshold*.85;
        let started = 0;
        const original = aiInitiateBattle;
        try {
          aiInitiateBattle = (lead, target, contacts) => {
            if (lead===unit && target===null && contacts.includes(foe)) started++;
          };
          aiExecuteOrders('wei');
        } finally { aiInitiateBattle = original; }
        return [started,unit.status,unit.hexPath.length,unit._aiHaltTurn];
      };
      result.engagement = [engagement(4),engagement(5)];

      const frontier = [...aiFrontierEnemyCities('wei')].find(id=>CITY_MAP[id]);
      const select = cooldown => {
        const available = friendly('曹仁',field);
        stage(available);
        const goal = at(frontier);
        G.fog.wei = {[hkey(goal.col,goal.row)]:FOG_VISIBLE};
        delete fac._aiPlan;
        fac._aiTargetCooldowns = {[frontier]:cooldown};
        _aiFuzzySiegeWinRate = () => 1;
        aiSelectTargets('wei');
        return [fac._aiPlan.targets.map(t=>t.cityId),available._aiTarget??null];
      };
      result.cooldown = {id:frontier,active:select(G.turn+1),expires:select(G.turn)};

      const city = Object.assign(G.cities.chengdu,{fac:'shu',garrison:60,morale:80});
      const siege = (decay,rate) => {
        city.siegeDecay = decay;
        const approach = hexNeighbors(CITY_MAP.chengdu.q,CITY_MAP.chengdu.r).find(passable);
        const unit = friendly(leader,approach,{...order,status:'siege',siegeTarget:city.id,_siegeTurnCount:3});
        stage(unit);
        _aiFuzzySiegeWinRate = () => rate;
        const original = resolveSiegeBattle;
        let attacks = 0;
        try {
          resolveSiegeBattle = (attackers, defenders, target) => {
            if (target.id === city.id && attackers.includes(unit) && defenders.length===0) attacks++;
            return null;
          };
          aiDoSiege('wei');
        } finally { resolveSiegeBattle = original; }
        return [attacks,unit._siegeTurnCount];
      };
      const threshold = getAiPersonality('wei').siegeThreshold;
      result.siege = [siege(.69,threshold-.01),siege(.70,threshold-.01),siege(.69,threshold)];
      return result;
    } finally {
      fuzzyEstimateWinRate = estimate;
      _aiFuzzySiegeWinRate = siegeEstimate;
    }
  });
  console.log(JSON.stringify(results));
  assert.deepEqual(results.urgency,[['defend',undefined,false],['attack',undefined,true]]);
  assert.deepEqual(results.winRate,[['defend',undefined,false],['attack',undefined,true],['attack',undefined,true]]);
  assert.deepEqual(results.range,[['attack','defend',true],['attack','idle',true]]);
  assert.deepEqual(results.cumulative,[['attack','defend',true],['attack','defend',true]]);
  assert.equal(results.realCumulative[0].length,2);
  assert.deepEqual(results.realCumulative.slice(1),['defend','attack']);
  assert.equal(results.drawCount,161);
  assert.deepEqual(results.engagement,[[0,'halt',1,16],[1,'halt',1,15]]);
  assert.deepEqual(results.pursuit,[['attack','halt',20,false],['attack','march',null,true],['attack','march',null,true]]);
  assert.ok(results.cooldown.id);
  assert.deepEqual(results.cooldown.active,[[],null]);
  assert.deepEqual(results.cooldown.expires,[[results.cooldown.id],results.cooldown.id]);
  assert.deepEqual(results.siege,[[0,3],[1,4],[1,4]]);
});
module.exports = {run};
