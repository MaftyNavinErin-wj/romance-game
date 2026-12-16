'use strict';
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r146-queue',async page=>{
  await page.evaluate(async()=>{
    const check=(ok,msg)=>{if(!ok)throw Error(msg);};
    const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    const base=_serializeG();
    const pair=status=>{
      for(const k of ['wei-wu','wu-wei'])G.diplo[k]={status,rel:50};
    };
    pair('neutral');
    const offer={vassal:'wei',suzerain:'wu',type:'aiForced'};
    _pendingVassalOffer=offer;
    _checkPendingCourtAfterPopup(0);
    check(_activeVassalOffer===offer,'offer scheduled');
    for(const c of Object.values(G.cities))if(c.fac==='wu')c.fac='shu';
    await sleep(660);
    const modal=document.getElementById('genericModal');
    check(!_activeVassalOffer&&!modal.dataset.vassalOffer&&!isVassal('wei'),'lost city before display');
    showDiploVassal(offer);
    check(!_activeVassalOffer,'stale redraw');
    G.cities.jianye.fac='wu';
    setFactionIdentity('wu','stage','warlord');
    _checkPendingCourtAfterPopup(0);
    check(!_activeVassalOffer&&!isVassal('wei'),'no automatic revival');
    showDiploVassal({...offer});
    check(modal.dataset.vassalOffer==='wei'&&modal.textContent.includes('无纳贡'),'fresh nominal offer');
    modal.querySelector('#genericModalBody button').click();
    check(!_activeVassalOffer&&!isVassal('wei'),'acknowledge forced notice');
    showDiploVassal({vassal:'wu',suzerain:'wei',type:'aiSubmit'});
    modal.querySelector('[data-vassal-answers] button[value="reject"]').click();
    check(!_activeVassalOffer&&!isVassal('wei')&&G.diplo['wu-wei'].rel===40,'ordinary refusal');

    for(const action of [diploSubmitVassal,diploDemandVassal]){
      for(const reason of ['war','acted','wei','wu']){
        _deserializeG(base);
        pair(reason==='war'?'enemy':'neutral');
        if(reason==='acted')G._diploActed_wei=true;
        if(reason==='wei'||reason==='wu')_setVassalStatus(reason,'shu');
        const snapshot=()=>JSON.stringify([G.diplo,G._diploActed_wei,G.reputation]);
        const old=snapshot();
        check(!action('wei','wu')&&snapshot()===old,'preserve existing guard '+action.name+'/'+reason);
      }
      _deserializeG(base);
      pair('neutral');
      battleFixture.roll(0.99);
      check(action('wei','wu')&&!isVassal('wei')&&!isVassal('wu')&&G._diploActed_wei,'landed refusal');
    }
    // Loading a different game cancels delayed decisions, including the chained council.
    for(const kind of ['peace','vassal','court']){
      _deserializeG(base);
      if(kind==='peace')_pendingPeaceOffer={from:'shu',to:'wei'};
      if(kind==='vassal')_pendingVassalOffer=offer;
      if(kind==='court')window._pendingCourtCouncil=[];
      _checkPendingCourtAfterPopup(30);
      check(_activePeaceOffer||_activeVassalOffer||_activeCourtCouncil,'callback scheduled '+kind);
      _deserializeG(base);
    }
    await sleep(660);
    check(!modal.dataset.vassalOffer&&!modal.dataset.peaceOffer&&!_activeCourtCouncil,'callbacks cancelled after reload');
  });
});
module.exports={run};
