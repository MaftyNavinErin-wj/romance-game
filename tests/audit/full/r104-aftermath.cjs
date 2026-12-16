'use strict';
const assert = require('node:assert/strict');
const {battleCase} = require('../r20-battle-fixture.cjs');

const run = battleCase('r104-aftermath',async page => {
  for (const mode of ['kept','surrender','retaken','queue','opened','empty']) {
    const result = await page.evaluate(async mode => {
      G.playerFac = G.selFac = 'wei';
      initGame('214');
      G.turn = 23;
      const {army,stage,roll,at} = battleFixture;
      const c = Object.assign(G.cities.shangyong,{fac:'shu',garrison:50,morale:80,siegeDecay:.9});
      for(const [a,b] of [['wei','shu'],['wu','shu'],['wei','wu']])
        G.diplo[a+'-'+b].status=G.diplo[b+'-'+a].status='enemy';
      const {q,r}=CITY_MAP[c.id];
      const ring=hexNeighbors(q,r).filter(p=>!HEX_CITY[hkey(...at(p))]&&!isWaterHex(...at(p))&&getHexMoveCost(...at(p),'heavy')<999);
      const front = i => ({pos:ring[i],status:'siege',siegeTarget:c.id,_siegeTurnCount:3});
      const a=army('wei','张辽',1800,front(0));
      const b=army('wu','甘宁',20000,front(1));
      if(mode==='kept') stage(a);
      else stage(a,b);
      roll(.99);
      const record=()=>[c.fac,c.morale,c.pop,c.gentry,G.factions.wei.res.gold,G.reputation.wei];
      const observed=[];
      const apply=_applySiegeAftermath;
      const runAI0=runAI, events=rollEventsV2;
      const settle = () => {
        aiDoSiege('wei');
        if (c.fac!=='wei' || _battleReports[0]?._siegeAftermathCityId!==c.id) throw Error('first siege');
        if(mode==='surrender') c.counties.forEach(county=>{county.loyalty=0;});
        if(mode==='retaken'||mode==='queue'||mode==='empty'){
          aiDoSiege('wu');
          if(c.fac!=='wu') throw Error('second siege');
        }
      };
      try {
        _applySiegeAftermath=(id,fac,choice)=>{
          const before=record();
          const ret=apply(id,fac,choice);
          if(id===c.id && fac==='wei' && JSON.stringify(before)!==JSON.stringify(record()))
            observed.push([fac,before[0],choice]);
          return ret;
        };
        if(['kept','surrender','retaken'].includes(mode)){
          _fastForward=true;
          runAI=async()=>settle();
          rollEventsV2=()=>{};
          await nextTurn();
          return {owner:c.fac,turn:G.turn,observed,pending:G._pendingSiegeAftermath};
        }
        _fastForward=false;
        if(mode==='opened'){
          aiDoSiege('wei');
          G._pendingSiegeAftermath=[c.id,'xuchang'];
          _showPendingSiegeAftermath();
        } else {
          settle();
          if(mode==='empty'){
            G._pendingSiegeAftermath=[c.id];
            return {owner:c.fac,observed,shown:_showPendingSiegeAftermath(),pending:G._pendingSiegeAftermath};
          }
          G._pendingSiegeAftermath=[c.id,'xuchang'];
        }
        const button=()=>document.querySelector('#genericModalBody button[onclick*="_onSiegeAftermath"]');
        if(mode==='opened'){
          const stale=button();
          aiDoSiege('wu');
          if(c.fac!=='wu')throw Error('second siege');
          stale.click();
        } else _showPendingSiegeAftermath();
        const current=button()?.getAttribute('onclick');
        if(current?.includes('xuchang')) button().click();
        return {owner:c.fac,observed,current,pending:G._pendingSiegeAftermath};
      } finally { _applySiegeAftermath=apply;runAI=runAI0;rollEventsV2=events;_fastForward=false; }
    },mode);
    console.log(mode,JSON.stringify(result));
    assert.equal(result.owner,mode==='kept'?'wei':'wu');
    assert.deepEqual(result.observed,mode==='kept'?[['wei','wei','pacify']]:[]);
    if(['kept','surrender','retaken'].includes(mode)) assert.equal(result.turn,24);
    else if(mode==='empty') assert.equal(result.shown,false);
    else assert.match(result.current,/xuchang/);
    assert.equal(result.pending,null);
  }
});
module.exports={run};
