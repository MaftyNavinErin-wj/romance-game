'use strict';
const {auditEvent}=require('../event-branches.cjs');
const {launchGame}=require('../../visual_common');
function run(launch=launchGame){
  return auditEvent('r73-scholar',launch,()=>{
    const {init,isolate,click,assert}=eventAudit;
    for(const change of ['stays','leaves','reload','auto']){
      init();
      isolate('scholar_visit');
      G.turn=18;
      G.units=[];
      const city=Object.values(G.cities).find(c=>c.fac==='wei');
      const name='张辽';
      city.prefect=name;
      city.popQuality=50;
      G.factions.wei.res.gold=500;
      G.genJoinTurn[name]=1;
      G.genStatExp[name]={pol:0,int:0,com:0,war:0};
      G.genLoyalty[name]=G.loyaltyAccum[name]=change==='stays'?80:10;
      rollEventsV2();
      const event=G._pendingEvent;
      assert(event.ctx.nearbyGens,[name],'serving prefect invited');
      checkLoyaltyThresholds();
      assert(hasFacGen('wei',name),change==='stays','roster at settlement');
      if(change==='reload') _deserializeG(_serializeG());
      if(change==='auto'){
        G._pendingEvent=null;
        _fastForward=true;
        _autoResolvePlayerEvent(event);
        _fastForward=false;
      } else click(0);
      const current=G.cities[city.id];
      assert(['pol','int','com','war'].map(key=>(G.genStatExp[name]?.[key]??0)>0),
        Array(4).fill(change==='stays'),change+' lecture attendance');
      // A lecture without officers still benefits the city. Automatic selection prefers writing.
      const book=change==='auto';
      assert([G.factions.wei.res.gold,current.popQuality,G._eventCooldown.scholar_visit],
        [book?300:400,book?58:53,8],change+' city and cost');
    }
  });
}
module.exports={run};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
