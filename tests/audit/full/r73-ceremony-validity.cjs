'use strict';
const {auditEvent}=require('../event-branches.cjs');
const {launchGame}=require('../../visual_common');
function run(launch=launchGame){
  return auditEvent('r73-ceremony-validity',launch,()=>{
    const {init,def,assert,click}=eventAudit;
    function fixture(limit) {
      init('shu');
      G.turn=18;
      G.units=[];
      const event=def('general_ceremony');
      const ctx=event.condition('shu');
      if(ctx.allCands.length<6) throw Error('Need six serving candidates');
      ctx.allCands=ctx.allCands.slice(0,limit);
      ctx.fid='shu';
      const evt={def:event,ctx,fid:'shu',forPlayer:true};
      const departed=ctx.allCands[0];
      G.genJoinTurn[departed]=1;
      G.genLoyalty[departed]=G.loyaltyAccum[departed]=10;
      return {evt,departed};
    }
    for(const mode of ['queue','click','reload','auto']){
      const {evt,departed}=fixture(5);
      if(mode==='queue') G._eventQueue.push(evt);
      if(mode==='click'||mode==='reload') _showEventToPlayer(evt);
      checkLoyaltyThresholds();
      if(mode==='queue') _popEventQueue();
      if(mode==='click') click(0);
      if(mode==='reload') _deserializeG(_serializeG());
      if(mode==='auto'){
        _fastForward=true;
        _autoResolvePlayerEvent(evt);
        _fastForward=false;
      }
      assert([!!G._pendingEvent,!!G._pendingCeremony,!!G._eventFired?.general_ceremony,
        G._eventCooldown?.general_ceremony||0,G.genLoyalty[departed]],
        [false,false,false,0,10],mode+' cannot reward four or consume a cooldown');
    }
    for(const mode of ['confirm','reload']){
      const {evt,departed}=fixture(6);
      _showEventToPlayer(evt);
      click(0);
      const boxes=()=>[...document.querySelectorAll('#ceremonyModal .crm-cb')];
      boxes().slice(0,5).forEach(cb=>cb.click());
      checkLoyaltyThresholds();
      if(mode==='reload') _deserializeG(_serializeG());
      else document.querySelector('#crm-confirm').click();
      assert([boxes().length,boxes().filter(cb=>cb.checked).length,boxes().some(cb=>cb.value===departed),
        !!G._eventFired?.general_ceremony],[5,4,false,false],mode+' drops invalid selections');
      boxes().find(cb=>!cb.checked).click();
      document.querySelector('#crm-confirm').click();
      assert([G._eventFired?.general_ceremony,!!G._pendingCeremony,G.genLoyalty[departed]],
        [G.turn,false,10],mode+' replacement can be confirmed');
    }
  });
}
module.exports={run};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
