'use strict';
const assert = require('node:assert/strict');
const {battleCase} = require('../r20-battle-fixture.cjs');

const run = battleCase('r97-duplicate-defender', async page => {
  const results = await page.evaluate(() => {
    const {army,stage,roll} = battleFixture;
    roll(.5);
    G.playerFac='wu';
    G.diplo['wei-shu'].status=G.diplo['shu-wei'].status='enemy';
    const city=CITY_MAP.xuchang;
    const map=_buildTerritoryMap();
    const tile = d => Object.keys(map).map(hparse).find(p =>
      map[hkey(p.col,p.row)].cityId==='xuchang' && !HEX_CITY[hkey(p.col,p.row)] &&
      !isWaterHex(p.col,p.row) && getHexMoveCost(p.col,p.row,'light')<999 &&
      hexDist(p.col,p.row,city.q,city.r)===d);
    const original=fuzzyEstimateWinRate;
    try {
      return [1,2].map(d=>{
        const foe=army('shu','张飞',12000,{pos:tile(5)});
        const guard=army('wei','曹仁',3000,{pos:tile(d),status:d===1?'camp':'march',
          _aiRole:'defend',_aiTarget:'xuchang'});
        const reserve=army('wei','曹操',3000,{pos:{col:CITY_MAP.xiaopei.q,row:CITY_MAP.xiaopei.r},_aiRole:'idle'});
        stage(foe,guard,reserve);
        G.fog.wei={[hkey(foe.hq,foe.hr)]:FOG_VISIBLE};
        const seen=[];
        fuzzyEstimateWinRate=(units,enemies,fid)=>{
          const labels=units.map(u=>u===guard?'guard':'reserve');
          seen.push(labels);
          return units.length >= 2 ? .57 : .4;
        };
        aiDefendResponse('wei');
        return {d,seen,role:reserve._aiRole};
      });
    } finally { fuzzyEstimateWinRate=original; }
  });
  console.log(JSON.stringify(results));
  assert.deepEqual(results,[
    {d:1,seen:[['guard'],['guard'],['guard','reserve']],role:'defend'},
    {d:2,seen:[['guard'],['guard','reserve']],role:'defend'},
  ]);
});
module.exports={run};
