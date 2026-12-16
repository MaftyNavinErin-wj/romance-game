'use strict';
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r139-endings',async page=>{
  await page.evaluate(()=>{
    const {stage,army}=battleFixture;
    const check=(test,label)=>{if(!test)throw Error(label);};
    const schedule=scheduleGameEndOverlay;
    const scheduled=[];
    scheduleGameEndOverlay=(...args)=>scheduled.push(args);
    try{
      // Roster changes before a ceremony: display the remaining five candidates and preserve four picks.
      const names=['张辽','乐进','于禁','张郃','徐晃'];
      G._pendingCeremony={fid:'wei',allCands:[...names,'已离开'],picked:[...names.slice(0,4),'已离开']};
      _renderCeremonyPicker();
      check(G._pendingCeremony?.title==='五子良将','five Wei officers');
      check(G._pendingCeremony.picked.length===4&&document.getElementById('crm-confirm').disabled,'drop invalid pick');
      document.getElementById('crm-count').remove();
      document.getElementById('crm-confirm').remove();
      _updateCeremonyBtn();delete G._pendingCeremony;
      _updateCeremonyBtn();_renderCeremonyPicker();
      check(!document.getElementById('ceremonyModal'),'no ceremony left');
      // Older data: missing optional ledgers, no heir, another faction's siege at the head.
      const ai=army('wu','吕蒙',2000);
      stage(ai);
      _pendingSiegeArrival={unitId:ai.id,cityId:'chengdu',following:[{unitId:ai.id,cityId:'xuchang'}]};
      _activePeaceOffer={from:'wei',to:'shu'};
      const modal=document.getElementById('genericModal');
      modal.style.display='flex';
      document.getElementById('genericModalBody').textContent='unrelated';
      for(const key of ['_tradeAgreements','_eventPromises','genPendingPool','transfers','_eventQueue','_pendingPrisoners'])delete G[key];
      G.generals.wei=[];
      eliminateRulerlessFaction('wei','曹操');
      check(G.factions.wei._eliminated&&G.cities.xuchang.fac==='none','loss of ruler');
      check(_activePeaceOffer===null&&modal.style.display==='flex','preserve unrelated dialog');
      check(_pendingSiegeArrival.cityId==='chengdu'&&!_pendingSiegeArrival.following.length,'retain unrelated siege only');
      check(G._defeatShown&&scheduled.length===1&&scheduled[0][1]===false,'one targeted defeat');
      checkElimination('wei');
      check(scheduled.length===1,'repeat elimination');
      // The global pass must resolve the whole roster before it schedules the result.
      initGame('214');scheduled.length=0;
      for(const city of Object.values(G.cities))if(city.fac==='wei')city.fac='none';
      G.units=G.units.filter(u=>u.fac!=='wei');
      const veteran=G.generals.wei.find(g=>g.role!=='ruler');
      addWildGenDef({...veteran,minTurn:G.turn,defectedFrom:'wei'});
      checkElimination();
      check(G.factions.wei._eliminated&&scheduled.length===1&&scheduled[0][1]===false,'one global defeat');
      check(G.wildPool.filter(n=>n===veteran.name).length<=1,'no duplicate recruitment');
    }finally{scheduleGameEndOverlay=schedule;}
  });
});
module.exports={run};
