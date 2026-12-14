'use strict';
const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r33-events-harvest-supply', launch, () => {
    const { assert, click, init, isolate, def } = eventAudit;
    for(const option of [0,1,2]){
      init('shu');
      isolate('harvest_bounty');
      const c=G.cities.chengdu;
      for(const place of Object.values(G.cities))if(place!==c && place.fac==='shu') place.fac='wei';
      Object.assign(c,{pop:100000,garrison:90000,buildings:{},buildQueue:[],morale:94,_grainBonus:0});
      c.base.food=0;
      c.counties.forEach(k=>k.loyalty=50);
      c.gentry=_aggregateGentry(c);
      const unit=G.units.find(u=>u.fac==='shu');
      const {q,r}=CITY_MAP.chengdu;
      const make=(distance,id)=>({...unit,id,hq:q+distance,hr:r,status:'halt',
        squads:[{...unit.squads[0],troops:1500,maxTroops:1500,morale:92}]});
      G.units=[make(2,'inner'),make(3,'outer')];
      invalidateCityCache();
      const loss=-getCityFoodNet(c);
      assert(loss>0,true,'deficit required');
      c.storage=loss*9;
      G.seasonIdx=SEASONS.indexOf('夏');
      assert(def('harvest_bounty').condition('shu'),false,'summer');
      G.seasonIdx=SEASONS.indexOf('秋');
      c.storage=loss*8;
      rollEventsV2();
      assert(!!G._pendingEvent,false,'exactly 8 turns of food');
      c.storage++;
      const start=c.storage;
      rollEventsV2();
      assert(G._pendingEvent?.ctx.city.id,'chengdu','one more than 8 turns of stock');
      const previous=_serializeG();
      _deserializeG(previous);
      assert(G._pendingEvent?.def.id,'harvest_bounty','pending event restored');
      click(option);
      resolveEventChoice(option);
      const city=G.cities.chengdu;
      assert([city.storage,city._grainBonus,city.morale,city.gentry,G.units.map(u=>u.squads[0].morale)],
        [Math.floor(start*[0.85,1,0.9][option]),0.15,option===2?99:94,option===2?55:50,
          [option===0?100:92,92]],'one harvest payment, permanent bonus and two-hex radius');
    }
    for(const restored of [false,true]) {
      init('shu');
      isolate('supply_crisis');
      const u=G.units.find(u=>u.fac==='shu');
      u._noSupplyTurns=1;
      rollEventsV2();
      assert(G._pendingEvent?.ctx.unit.id,u.id,'supply crisis');
      if(restored) u._noSupplyTurns=0;
      click(0);
      assert(u._extraRations||0,restored?0:2,'supply recovery before choice');
    }
  });
}
module.exports={run};
if(require.main===module)run().catch(error=>{console.error(error);process.exitCode=1;});
