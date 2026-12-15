'use strict';
const assert = require('node:assert/strict');
const {battleCase} = require('../r20-battle-fixture.cjs');

const run = battleCase('r89-roster-replay', async page => {
  const result = await page.evaluate(() => {
    const {army,stage} = battleFixture;
    const {q:col,r:row} = CITY_MAP.xuchang;
    const unit = army('wei','张辽',1900,{pos:{col,row}, status:'garrison', _noSupplyTurns:2, _extraRations:2});
    Object.assign(unit.squads[0],{maxTroops:5000,_mustered:2000,_musterTarget:5000});
    stage(unit);
    const legacy = JSON.parse(_serializeG());
    legacy.units[0]._siegeDebuff = 0.75;
    legacy.units[0]._extraRations = 6;
    legacy._pendingSiegeAftermath = 'xuchang';
    delete legacy.__meta._statsHistory;
    delete legacy.cities.chengdu.counties;
    const read = () => {
      const u = G.units[0], sq = u.squads[0];
      return [u._extraRations,'_siegeDebuff' in u,G._pendingSiegeAftermath,
        sq.troops,sq._mustered,sq._musterTarget,_statsHistory.length];
    };
    _deserializeG(JSON.stringify(legacy));
    const first = read();
    _deserializeG(_serializeG());
    const second = read();
    G.cities.xuchang.fac = 'shu';
    processMuster();
    const lostCity = read();
    const empty = JSON.parse(_serializeG());
    empty.units = [];
    _deserializeG(JSON.stringify(empty));
    return {first,second,lostCity,empty:[G.units.length,G._pendingSiegeAftermath]};
  });
  assert.deepEqual(result.first,[2,false,['xuchang'],1900,2000,5000,0]);
  assert.deepEqual(result.second,result.first);
  assert.deepEqual(result.lostCity,[2,false,['xuchang'],1900,null,null,0]);
  assert.deepEqual(result.empty,[0,['xuchang']]);
});
module.exports = {run};
