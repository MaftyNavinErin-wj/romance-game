'use strict';
const assert = require('node:assert/strict');
const {battleCase} = require('../r20-battle-fixture.cjs');

const run = battleCase('r94-claim', async page => {
  const capture = (first, second) => page.evaluate(async ([first, second]) => {
    G.playerFac = G.selFac = 'wu';
    initGame('214');
    const {army, stage, roll, at} = battleFixture;
    const city = Object.assign(G.cities.shangyong, {fac:'shu', garrison:50, morale:80, siegeDecay:0});
    G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
    G._warClaimStrength = {'wei-shu':first, 'shu-wei':second};
    const {q,r} = CITY_MAP[city.id];
    const spots = hexNeighbors(q,r).filter(p=>!HEX_CITY[hkey(...at(p))] && !isWaterHex(...at(p)) && getHexMoveCost(...at(p),'heavy')<999);
    const front = i => ({pos:spots[i], status:'siege', siegeTarget:city.id, _siegeTurnCount:2});
    const a = army('wei','张辽',1500,front(0));
    stage(a);
    roll(.99);
    const take = (actor,guards) => {
      const report = resolveSiegeBattle([actor],guards,city,city.name);
      if (!report.atkWins || city.fac !== actor.fac) throw Error('siege setup failed');
      return city._yibingBuff?.expiresAt - G.turn || 0;
    };
    const old = take(a,[]);
    G.turn++;
    const b = army('shu','关羽',18000,front(1));
    stage(a,b);
    const days = take(b,[a]);
    const read = () => calcRecruitCost('shu','shangyong',5000);
    const cost = read();
    if(!await saveToSlot(1) || !await loadFromSlot(1)) throw Error('save/load');
    const reload = read();
    G.turn += 9;
    return {old, days, cost, reload, expired:read()};
  },[first,second]);
  for (const second of ['none','weak','medium','strong']) {
    const control = await capture('none',second);
    const actual = await capture('strong',second);
    console.log(second, JSON.stringify({control,actual}));
    assert.equal(control.old,0);
    assert.equal(actual.old,9);
    assert.equal(actual.cost,actual.reload);
    assert.equal(actual.cost,control.cost);
    assert.equal(actual.days,second==='strong'?9:0);
    assert.equal(actual.cost < actual.expired,second==='strong');
  }
});
module.exports = {run};
