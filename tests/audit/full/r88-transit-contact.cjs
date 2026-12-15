'use strict';
const assert = require('node:assert/strict');
const {battleCase} = require('../r20-battle-fixture.cjs');
const run = battleCase('r88-transit-contact', async page => {
  const cases = await page.evaluate(() => {
    const {army, stage, at} = battleFixture;
    const tiles = [[62,24],[63,24],[64,25],[65,25],[66,26]].map(([col,row])=>({col,row}));
    if(HEX_CITY[hkey(...at(tiles[0]))]!=='xiaopei' || HEX_CITY[hkey(...at(tiles[4]))]!=='xuzhou')
      throw Error('214 route changed');
    const advance = (mode) => {
      const u = army('wei','张辽',3600,{pos:tiles[0],status:'garrison',_transitCity:'xiaopei',
        hexPath:tiles.slice(1),movePath:['xuzhou'],type:'heavy'});
      const gates = [];
      if(mode==='empty') u.hexPath = [], u.status = 'march';
      if(mode==='neutral' || mode==='hostile') {
        G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = mode==='neutral'?'neutral':'enemy';
        gates.push(army('shu','魏延',3200,{pos:tiles[1]}));
      }
      if(mode==='clear' || mode==='blocked'){
        gates.push(army('wei','曹仁',2400,{pos:tiles[1]}), army('wei','许褚',2700,{pos:tiles[2]}));
        if(mode==='blocked') gates.push(army('wei','张郃',2200,{pos:tiles[3]}));
      }
      stage(u,...gates);
      processUnitMovement();
      return [[u.hq,u.hr],u.status,u.hexPath.length,u._transitCity??null,getUnitTroops(u),
        gates.map(g=>[g.hq,g.hr,getUnitTroops(g)])];
    };
    const city = (relation, side) => {
      _pendingSiegeArrival = null;
      const u = army('wei','张辽',3600,{pos:tiles[3],status:'march',hexPath:[tiles[4]],movePath:['xuzhou']});
      stage(u);
      G.playerFac = side;
      G.cities.xuzhou.fac = 'shu';
      G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = relation;
      processUnitMovement();
      return [[u.hq,u.hr],u.status,u.hexPath.length,u.siegeTarget??null,_pendingSiegeArrival?.cityId??null];
    };
    const field = ['empty','neutral','hostile','clear','blocked'].map(advance);
    return {field, cities:[city('neutral','wei'),city('enemy','wei'),city('enemy','shu')]};
  });
  console.log(JSON.stringify(cases));
  const {field,cities} = cases;
  assert.deepEqual(field.map(row=>row.slice(0,5)), [
    [[62,24],'halt',0,null,3600],[[62,24],'garrison',0,null,3600],[[62,24],'halt',4,null,3600],
    [[65,25],'march',1,null,3600],[[62,24],'halt',4,null,3600]
  ]);
  assert.deepEqual(field[4][5], [[63,24,2400],[64,25,2700],[65,25,2200]]);
  assert.deepEqual(cities, [
    [[65,25],'halt',0,null,null],[[65,25],'siege',0,'xuzhou','xuzhou'],[[65,25],'siege',0,'xuzhou',null]
  ]);
});
module.exports = {run};
