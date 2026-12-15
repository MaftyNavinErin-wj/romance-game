'use strict';
const assert = require('node:assert/strict');
const {battleCase} = require('../r20-battle-fixture.cjs');

const run = battleCase('r96-support', async page => {
  const result = await page.evaluate(() => {
    const {army,stage,roll,at} = battleFixture;
    G.playerFac = 'shu';
    G.diplo['wei-wu'].status=G.diplo['wu-wei'].status='enemy';
    const city = Object.assign(G.cities.jianye,{fac:'wu',garrison:50,morale:80,siegeDecay:.8});
    const {q,r} = CITY_MAP[city.id];
    const free = p=>!HEX_CITY[hkey(...at(p))] && !isWaterHex(...at(p)) && getHexMoveCost(...at(p),'heavy')<999;
    const first = hexNeighbors(q,r).find(free);
    const second = hexNeighbors(...at(first)).find(p=>free(p)&&hexDist(q,r,...at(p))===2);
    const siege = army('wei','张辽',6500,{pos:first,status:'siege',siegeTarget:city.id});
    const support = army('wei','夏侯惇',4200,{pos:second,_aiRole:'attack',_aiTarget:city.id});
    const reserve = army('wei','满宠',2300,{pos:hexNeighbors(...at(second)).find(p=>free(p)&&hexDist(q,r,...at(p))===3),
      _aiRole:'attack',_aiTarget:'wuchang'});
    const defender = army('wu','徐盛',150,{pos:{col:q,row:r},status:'garrison'});
    stage(siege,support,reserve,defender);
    G.genPost['孙权'] = ALL_POSTS[0].name;
    roll(.99);
    aiDoSiege('wei');
    const report = _battleReports[0];
    return {count:_battleReports.length,won:report.atkWins,owner:city.fac,joining:report._atkUnitIds,
      expected:[siege.id,support.id],diff:10700-getUnitTroops(siege)-getUnitTroops(support),loss:report.atkLost,
      city:[siege.status,getUnitNodeId(siege)],field:[support.status,support._aiRole,support._aiTarget,
        support.hq===second.col&&support.hr===second.row],reserve:[getUnitTroops(reserve),reserve._aiTarget]};
  });
  console.log(JSON.stringify(result));
  assert.equal(result.count,1);
  assert.equal(result.won,true);
  assert.equal(result.owner,'wei');
  assert.deepEqual(result.joining,result.expected);
  assert.equal(result.diff,result.loss);
  assert.deepEqual(result.city,['garrison','jianye']);
  assert.deepEqual(result.field,['halt','idle',null,true]);
  assert.deepEqual(result.reserve,[2300,'wuchang']);
});
module.exports={run};
