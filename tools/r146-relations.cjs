'use strict';
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r146-relations',async page=>{
  await page.evaluate(()=>{
    const check=(ok,msg)=>{if(!ok)throw Error(msg);};
    const base=_serializeG();
    const isolate=(fid,target,status,rel)=>{
      for(const f of getScenarioFactions())if(f!==fid){
        G['_diploCD_'+fid+'_'+f]=f===target?0:1;
      }
      for(const key of [fid+'-'+target,target+'-'+fid])G.diplo[key]={status,rel};
    };
    const release=()=>{
      _deserializeG(base);
      G.turn=20;G.fog=null;
      _setVassalStatus('shu','wu');
      for(const c of Object.values(G.cities))if(c.fac==='wu')c.fac='wei';
      processFacEconomy();
      check(!isVassal('shu')&&G.diplo['wu-shu'].status==='neutral','release before diplomacy');
    };
    release();
    isolate('wei','shu','neutral',10);
    Object.assign(G.diplo['wei-shu'],{_brokenAllyTurn:19,_peaceTurn:19});
    setFactionIdentity('wei','type','emperor_holder');
    setFactionIdentity('shu','type','han_royal');
    G.feuds={'wei-shu':{turn:19}};
    G.claims={};
    const claims=getAvailableClaims('wei','shu');
    const weaker=claims.find(c=>c.strength!=='strong');
    check(weaker&&claims.some(c=>c.id==='imperial_decree'),'competing claims');
    for(const g of G.generals.wei){
      _scenarioMaterialized.genMeta[g.name]={...getGenMeta(g.name),values:['汉室死忠']};
    }
    battleFixture.roll(0);
    aiDoDiplo('wei');
    check(G.diplo['shu-wei'].status==='enemy'&&G.diplo['shu-wei']._betrayal,'war declared');
    check(G._warClaimStrength['wei-shu']===weaker.strength,'loyalists weaken decree');
    check(G.diplo['wu-shu'].status==='neutral','former suzerain stays neutral');

    for(const [player,gold,roll,cost] of [['wei',999,0,0],['wei',1000,0,1000],['wu',1000,0,1000],['wu',1000,0.99,300]]){
      release();
      G.playerFac=G.selFac=player;
      isolate('shu','wei','enemy',15);
      G.factions.shu.ethos.strategy=0;
      G.factions.shu.res.gold=gold;
      G.factions.wei.res.gold=500*100*powerIndex('shu');
      battleFixture.roll(roll);
      aiDoDiplo('shu');
      check(G.factions.shu.res.gold===gold-cost,'peace cost '+[player,gold,roll]);
      check(!!_pendingPeaceOffer===(player==='wei'&&cost===1000),'peace prompt');
      check((G.diplo['shu-wei'].status==='neutral')===(player==='wu'&&cost===1000),'bilateral peace');
      check(!isVassal('shu')&&G.diplo['wu-shu'].status==='neutral','peace preserves independence');
    }
  });
});
module.exports={run};
