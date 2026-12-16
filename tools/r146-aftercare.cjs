'use strict';
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r146-aftercare',async page=>{
  await page.evaluate(()=>{
    const base=_serializeG();
    const check=(ok,msg)=>{if(!ok)throw Error(msg);};
    for(const loyal of [true,false]){
      _deserializeG(base);
      G.turn=20;G.fog=null;
      _setVassalStatus('shu','wu');
      for(const c of Object.values(G.cities))if(c.fac==='wu')c.fac='shu';
      releaseLandlessVassals();
      check(!isVassal('shu'),'independent before diplomacy');
      setFactionIdentity('wei','type','emperor_holder');
      setFactionIdentity('wu','type','han_royal');
      G.claims={};G.feuds={};G.cityHistory={};
      for(const f of getScenarioFactions())G['_diploCD_wei_'+f]=f==='wu'?0:1;
      G.diplo['wei-wu']={status:'neutral',rel:10,_brokenAllyTurn:19};
      if(loyal){
        // Reproduce an incomplete pair from a partial save.
        delete G.diplo['wu-wei'];
        delete G.diplo['wei-shu'];
      }else G.diplo['wu-wei']={status:'neutral',rel:10};
      for(const g of G.generals.wei)_scenarioMaterialized.genMeta[g.name]={...getGenMeta(g.name),values:loyal?['汉室死忠']:[]};
      battleFixture.roll(0);
      aiDoDiplo('wei');
      check(G._warClaimStrength['wei-wu']===(loyal?'none':'strong'),'only decree available');
      check(G.diplo['shu-wu'].status==='neutral','former subject remains neutral');
    }
    _deserializeG(base);
    G.fog=null;
    G.diplo['wu-wei']={status:'enemy',rel:10};
    G.factions.wu.res.gold=1000;
    G.factions.wu.ethos.strategy=0;
    G.factions.wei.res.gold=500*100*powerIndex('wu');
    for(const f of getScenarioFactions())G['_diploCD_wu_'+f]=f==='wei'?0:1;
    _pendingPeaceOffer={from:'shu',to:'wei'};
    battleFixture.roll(0);
    aiDoDiplo('wu');
    check(_pendingPeaceOffer.from==='shu'&&G.factions.wu.res.gold===1000,'second offer cannot displace the first');
    const raw=JSON.parse(base);
    raw.factions.wei._eliminated=true;
    raw.factionRulers.wei=null;
    for(const c of Object.values(raw.cities))if(c.fac==='wei')c.fac='shu';
    raw.__meta._activeVassalOffer={vassal:'wu',suzerain:'wei'};
    _deserializeG(JSON.stringify(raw));
    check(!_activeVassalOffer&&!document.getElementById('genericModal').dataset.vassalOffer,'no request on eliminated player load');
  });
});
module.exports={run};
