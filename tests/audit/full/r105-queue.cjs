'use strict';
const {auditEvent}=require('../event-branches.cjs');

// Exercise the queue boundary with stale or incomplete snapshots. These include
// malformed records that are not evidence of a reachable player action.
function run(launch){
  return auditEvent('r105-queue',launch,()=>{
    const {init,assert,def,click}=eventAudit;
    init();
    const make=(id,ctx,fid='wei')=>({fid,def:def(id),ctx:{fid,...ctx},forPlayer:true});
    const c=G.cities.xuchang;
    const stale=G.cities.chengdu;
    const ceremony=make('general_ceremony',{allCands:[]});
    const petition=make('gentry_pressure',{noOfficeGens:['张辽']});
    const valid=make('plague',{city:c,hasClinic:false});
    G._eventFired={general_ceremony:G.turn};
    const ledger=()=>[c.pop,c.morale,stale.pop,stale.morale,G.factions.wei.res.gold,G._eventFired.general_ceremony];
    const prior=ledger();
    for(const sys of [PROMISE_REMINDER_DEF,C4_RIOT_DEF]){
      assert(_isQueuedEventStillValid({fid:'wei',def:sys,ctx:{genName:'甲、乙'}}),true,'system notice');
    }
    assert(_isQueuedEventStillValid(ceremony),false,'already awarded');
    delete G._eventFired.general_ceremony;
    for(const names of [null,['张辽','于禁','徐晃','乐进']]){
      assert(_isQueuedEventStillValid(make('general_ceremony',{allCands:names})),false,'not enough nominees');
    }
    G._eventFired.general_ceremony=G.turn;
    aiDefendResponse('unmapped');
    _triggerGentryBetray('unmapped','shu');
    _applySiegeAftermath(c.id,'wei','unmapped');
    G._eventQueue=[null,{ctx:{}},make('plague',{city:stale},'shu'),make('plague',{city:stale}),
      make('plague',{city:{id:'unmapped'}}),make('reckless_trouble',{cityId:'unmapped'}),
      make('flood_siege',{cityId:stale.id,unitId:'gone'}),make('plague',{city:c,enemyUnitId:'gone'}),
      ceremony,petition,make('gentry_pressure',{noOfficeGens:['张辽','于禁','马谡']}),valid];
    assert(_popEventQueue(),true,'queue reaches the valid event');
    assert(G._pendingEvent===valid,true,'stale records do not replace the live choice');
    assert([G._eventQueue.length,ledger()],[0,prior],'no stale event effects');
    const enabled=valid.def.choices(valid.ctx).findIndex(o=>!o.disabled);
    click(enabled);
    assert([G._pendingEvent,G._eventCooldown.plague],[null,valid.def.cooldown],'valid event settles once');
    assert([stale.pop,stale.morale],[prior[2],prior[3]],'lost city unaffected');
  });
}
module.exports={run};
