'use strict';
const assert = require('node:assert/strict');
const {battleCase} = require('../r20-battle-fixture.cjs');
const run = battleCase('r103-owner', async page => {
  for (const mode of ['retain','surrender','rebel']) {
    const results = await page.evaluate(async mode => {
      const {army,stage,roll,at} = battleFixture;
      const output = [];
      for (const claim of ['none','strong']) {
        G.playerFac = G.selFac = 'wu';
        initGame('214');
        const c = Object.assign(G.cities.shangyong,{fac:'shu',garrison:50,morale:80,siegeDecay:0});
        G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
        G._warClaimStrength = {'wei-shu':claim};
        const {q,r} = CITY_MAP[c.id];
        const spots = hexNeighbors(q,r).filter(p=>!HEX_CITY[hkey(...at(p))] && !isWaterHex(...at(p)) && getHexMoveCost(...at(p),'heavy')<999);
        const front = i => ({pos:spots[i],status:'siege',siegeTarget:c.id,_siegeTurnCount:2});
        const a = army('wei','张辽',3000,front(0));
        stage(a);
        roll(.99);
        const capture = resolveSiegeBattle([a],[],c,c.name);
        if (!capture.atkWins || c.fac !== 'wei') throw Error('first capture');
        const initial = !!c._yibingBuff;
        G.turn++;
        if (mode==='rebel') {
          Object.assign(c,{morale:1,garrison:0,majorRebellionCooldown:0});
          roll(0);
          checkRebellions();
        } else {
          const b = army('shu','关羽',5400,front(1));
          stage(a,b);
          c.counties.forEach(county=>{county.loyalty=mode==='retain'?80:0;});
          processGentry();
        }
        const read = () => {
          const city=G.cities.shangyong;
          return [city.fac,city._yibingBuff?.expiresAt ?? null,
            city.fac==='rebel'?null:calcRecruitCost(city.fac,city.id,5000)];
        };
        const now=read();
        if (!await saveToSlot(1) || !await loadFromSlot(1)) throw Error('save/load');
        output.push({initial,now,reloaded:read()});
      }
      return output;
    },mode);
    console.log(mode,JSON.stringify(results));
    const [control,prior] = results;
    assert.equal(control.initial,false);
    assert.equal(prior.initial,true);
    for (const row of results) {
      assert.equal(row.now[0],{retain:'wei',surrender:'shu',rebel:'rebel'}[mode]);
      assert.deepEqual(row.now,row.reloaded);
    }
    if(mode==='retain') assert.ok(prior.now[2]<control.now[2] && prior.now[1]>0);
    else assert.deepEqual(prior.now,control.now);
  }
});
module.exports={run};
