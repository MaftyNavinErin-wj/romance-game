'use strict';
const assert = require('node:assert/strict');
const {battleCase} = require('../r20-battle-fixture.cjs');

const run = battleCase('r96-defense', async page => {
  const result = await page.evaluate(() => {
    const {army,stage,roll} = battleFixture;
    G.playerFac = 'wu';
    G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
    roll(.5);
    const fac = G.factions.wei;
    const at = id => ({col:CITY_MAP[id].q,row:CITY_MAP[id].r});
    const land = _buildTerritoryMap();
    const site = distance => hparse(Object.keys(land).find(k => {
      const {col,row} = hparse(k);
      return land[k].cityId==='xuchang' && !HEX_CITY[k] && !isWaterHex(col,row) &&
        getHexMoveCost(col,row,'light')<999 && hexDist(col,row,CITY_MAP.xuchang.q,CITY_MAP.xuchang.r)===distance;
    }));
    const enemy = army('shu','张飞',12000,{pos:site(2)});
    const outside = army('shu','马谡',3000,{pos:at('chengdu'),status:'garrison'});
    const show = e => { G.fog.wei[hkey(e.hq,e.hr)] = FOG_VISIBLE; };
    const order = {_aiRole:'defend',_aiTarget:'xuchang'};
    const unit = (name,status='halt')=>army('wei',name,60,{pos:site(1),status,...order});
    const respond = (...units)=>{ stage(...units,enemy,outside); aiDefendResponse('wei'); };
    G.fog.wei = {};
    show(outside);
    const blind = unit('曹仁');
    respond(blind);
    const hidden = [blind._aiRole,blind._aiTarget];
    show(enemy);
    fac.res.gold = fac.res.wood = 0;
    const poor = unit('曹仁');
    respond(poor);
    const evaluated = poor._aiPostureEvalTurn;
    fac.res.gold = CAMP_COST.gold;
    fac.res.wood = CAMP_COST.wood;
    respond(poor);
    const unfunded = [poor.status,evaluated===G.turn,fac.res.gold===CAMP_COST.gold];
    const moving = unit('曹仁','march');
    moving.hexPath = [at('xuchang')];
    respond(moving);
    const march = [moving.status,moving.hexPath.length];
    const candidates = ['张辽','满宠','夏侯惇','夏侯渊','曹操'].map((name,i)=>army('wei',name,2100,{
      pos:at('xiaopei'),status:'garrison',_aiRole:i===0?'attack':'idle',_aiTarget:i===0?'chengdu':null}));
    delete fac._aiPlan;
    const far = army('wei','徐晃',2100,{pos:at('wuwei'),status:'garrison',_aiRole:'idle'});
    const keep = unit('曹仁','camp');
    respond(keep,candidates[0],far,...candidates.slice(1));
    const assigned = [...candidates,far].map(u=>u._aiRole);
    const lone = army('wei','张辽',2100,{pos:at('xiaopei'),status:'garrison',_aiRole:'attack',_aiTarget:'chengdu'});
    respond(lone);
    const recalled = [lone._aiRole,lone._aiTarget];

    // Isolate the handoff from posture selection to pathfinding, including the no-route return.
    const choose = _aiChooseDefensePosture, path = hexAstar;
    const ambush = [];
    try {
      const dest = {...at('xiaopei'),terrain:getTerrainAt(CITY_MAP.xiaopei.q,CITY_MAP.xiaopei.r)};
      _aiChooseDefensePosture=()=>({type:'ambush',hex:dest});
      for (const reachable of [true,false]) {
        hexAstar=reachable?path:()=>null;
        const g = unit('荀彧');
        respond(g);
        ambush.push([g.status,g.hexPath.length>0,g._aiAmbushTarget?.col===dest.col]);
      }
      _aiChooseDefensePosture=()=> 'camp';
      fac.res.gold = 0;
      const dry = unit('曹仁');
      respond(dry);
      return {hidden,unfunded,march,assigned,recalled,ambush,dry:[dry.status,fac.res.gold,fac.res.wood===CAMP_COST.wood]};
    } finally { _aiChooseDefensePosture=choose; hexAstar=path; }
  });
  console.log(JSON.stringify(result));
  assert.deepEqual(result.hidden,['idle',null]);
  assert.deepEqual(result.unfunded,['halt',true,true]);
  assert.deepEqual(result.march,['march',1]);
  assert.deepEqual(result.assigned,['attack','defend','defend','defend','defend','idle']);
  assert.deepEqual(result.recalled,['defend','xuchang']);
  assert.deepEqual(result.ambush,[['march',true,true],['halt',false,false]]);
  assert.deepEqual(result.dry,['halt',0,true]);
});
module.exports = {run};
