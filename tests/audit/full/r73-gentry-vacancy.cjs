'use strict';
const {auditEvent}=require('../event-branches.cjs');
const {launchGame}=require('../../visual_common');
function run(launch=launchGame){
  return auditEvent('r73-gentry-vacancy',launch,()=>{
    const {init,isolate,click,assert}=eventAudit;
    for(const id of ['gentry_offer','gentry_unrest']) for(const change of ['stays','leaves','reload']){
      const offer=id==='gentry_offer',fid=offer?'wu':'wei';
      init(fid);
      isolate(id);
      G.turn=20;
      const city=G.cities[offer?'jianye':'ye'];
      const locals=G.generals[fid].filter(g=>g.role!=='ruler' && _isLocalGentryForCity(g.name,city.id));
      const name=locals[0].name;
      G.units=[];
      G.genPost={};
      for(const c of Object.values(G.cities).filter(c=>c.fac===fid)){ c.prefect=null; c.gentry=50; }
      if(offer){
        G.generals[fid]=G.generals[fid].filter(g=>g.role==='ruler'||locals.slice(0,2).includes(g));
        city.prefect=locals[1].name;
      }else{
        G.generals[fid]=G.generals[fid].filter(g=>!locals.includes(g)||g.name===name);
      }
      city.gentry=offer?72:20;
      city.counties.forEach(c=>c.loyalty=city.gentry);
      G.factions[fid].res.gold=800;
      G.genJoinTurn[name]=1;
      G.genLoyalty[name]=G.loyaltyAccum[name]=change==='stays'?80:10;
      rollEventsV2();
      assert(G._pendingEvent?.ctx.localGentryGens.map(g=>g.name),[name],id+' single candidate');
      checkLoyaltyThresholds();
      if(change==='reload') _deserializeG(_serializeG());
      const current=G.cities[city.id];
      const before=[current.prefect,current.gentry,G.factions[fid].res.gold];
      resolveEventChoice(1);
      if(change==='stays'){
        assert([current.prefect,G._pendingEvent],[name,null],id+' appointment');
      }else{
        assert([current.prefect,current.gentry,G.factions[fid].res.gold],before,id+' no charge');
        assert([G._pendingEvent?.def.id,G._eventCooldown[id]??0],[id,0],id+' keep alternatives');
        assert(G._pendingEvent.def.choices(G._pendingEvent.ctx)[1].disabled,true,'unavailable');
        assert(document.querySelector('#eventModal [onclick="resolveEventChoice(1)"]').style.pointerEvents,
          'none','disabled option is reflected in the open modal');
        click(0);
        assert([G._pendingEvent,G.factions[fid].res.gold],[null,offer?1300:400],id+' alternative');
      }
    }
  });
}
module.exports={run};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
