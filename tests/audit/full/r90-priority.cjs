'use strict';
const assert = require('node:assert/strict');
const {battleCase} = require('../r20-battle-fixture.cjs');

const run = battleCase('r90-priority',async page => {
  const result = await page.evaluate(() => {
    const {army,stage,roll} = battleFixture;
    G.playerFac = 'wu';
    G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
    const territory = _buildTerritoryMap();
    const around = (id,distance) => {
      const {q,r} = CITY_MAP[id];
      const key = Object.keys(territory).find(k => {
        const {col,row} = hparse(k);
        return territory[k].cityId===id && territory[k].fac==='wei' && !HEX_CITY[k] &&
          !isWaterHex(col,row) && getHexMoveCost(col,row,'light')<999 && hexDist(col,row,q,r)===distance;
      });
      if(!key) throw Error('missing tile '+id+' '+distance);
      return hparse(key);
    };
    const intruders = [['xuchang',3,'张飞'],['xuchang',2,'关羽'],['xuzhou',2,'赵云']].map(([id,d,name])=>
      army('shu',name,id==='xuchang'?12000:2500,{pos:around(id,d)}));
    G.fog.wei = Object.fromEntries(intruders.map(u=>[hkey(u.hq,u.hr),FOG_VISIBLE]));
    const guard = army('wei','曹仁',60,{pos:around('xuchang',1)});
    const reserves = ['夏侯惇','张辽','满宠'].map((name,i)=>army('wei',name,2200,{
      pos:around('xiaopei',i+1),_aiRole:i?'attack':'idle',_aiTarget:i?'chengdu':null}));
    const fac = G.factions.wei;
    const plan = {assignedUnits: [reserves[1].id,reserves[2].id,'other']};
    fac._aiPlan = {targets:[plan]};
    stage(guard,...reserves,...intruders);
    roll(.5);
    const stock = () => [fac.res.gold,fac.res.wood];
    fac.res.gold = CAMP_COST.gold;
    fac.res.wood = CAMP_COST.wood;
    aiDefendResponse('wei');
    const first = {guard:guard.status,cost:stock(),plan:plan.assignedUnits.slice(),
      orders:reserves.map(u=>[u._aiRole,u._aiTarget])};
    aiDefendResponse('wei');
    const repeat = stock();
    const former = ['ambush','camp'].map((status,i)=>army('wei',['夏侯渊','曹操'][i],2500,{
      status,pos:around('xuchang',i+1),_aiRole:'defend',_aiTarget:'xuchang'}));
    stage(...former);
    G.cities.xuchang.fac = 'shu';
    aiDefendResponse('wei');
    return {first,repeat,expired:former.map(u=>[u.status,u._aiRole,u._aiTarget]),
      breaking:former[1].campMobilizeTurns===CAMP_MOBILIZE_TURNS};
  });
  console.log(JSON.stringify(result));
  assert.deepEqual(result.first.orders,Array(3).fill(['defend','xuchang']));
  assert.deepEqual(result.first.plan,['other']);
  assert.equal(result.first.guard,'camp');
  assert.deepEqual(result.first.cost,[0,0]);
  assert.deepEqual(result.repeat,result.first.cost);
  assert.deepEqual(result.expired,[['halt','idle',null],['camp','idle',null]]);
  assert.ok(result.breaking);
});
module.exports = {run};
