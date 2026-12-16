'use strict';
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r146-scenarios',async page=>{
  await page.evaluate(()=>{
    const check=(ok,msg)=>{if(!ok)throw Error(msg);};
    const base=_serializeG();
    const lose=(lord,winner)=>{
      for(const c of Object.values(G.cities))if(c.fac===lord)c.fac=winner;
    };
    for(const rep of [20,45,80]){
      _deserializeG(base);
      G.turn=20;G.fog=null;
      _setVassalStatus('shu','wu');
      lose('wu','wei');
      releaseLandlessVassals();
      setFactionIdentity('shu','type','warlord');
      Object.assign(G.factions.shu.ethos,{mandate:100,strategy:100});
      Object.assign(G.factions.wu.ethos,{mandate:0,strategy:0});
      G.reputation.shu=rep;
      G.claims={};G.feuds={};G.cityHistory={};
      for(const f of getScenarioFactions())G['_diploCD_shu_'+f]=f==='wu'?0:1;
      for(const k of ['shu-wu','wu-shu'])G.diplo[k]={status:'neutral',rel:12};
      check(!getAvailableClaims('shu','wu').length,'no claims');
      battleFixture.roll(0);
      aiDoDiplo('shu');
      check((G.diplo['wu-shu'].status==='enemy')===(rep===80),'independent AI reputation '+rep);
      if(rep===80)check(G._warClaimStrength['shu-wu']==='none','ordinary declaration without a claim');
    }

    for(const year of ['214','190']){
      if(year==='190')startAs('caocao','190');
      else _deserializeG(base);
      const fid=G.playerFac;
      const [lord,third]=getScenarioFactions().filter(f=>f!==fid&&canBeSuzerain(f));
      check(lord&&third,'landed counterparts '+year);
      _setVassalStatus(fid,lord);
      lose(lord,third);
      const raw=JSON.parse(_serializeG());
      raw.__meta._pendingVassalOffer={vassal:third,suzerain:lord};
      const city=Object.values(raw.cities).find(c=>c.fac===fid);
      raw._pendingEvent={def:{id:'harvest_bounty'},ctx:{fid,city:{id:city.id}},fid};
      if(year==='190'){
        for(const c of Object.values(raw.cities))delete c.counties;
      }else{
        city.counties.shift();
        const u=raw.units[0];
        for(let q=0;q<100&&u.status!=='siege';q++)for(let r=0;r<100;r++){
          if(isWaterHex(q,r)){Object.assign(u,{status:'siege',hq:q,hr:r});break;}
        }
      }
      _deserializeG(JSON.stringify(raw));
      check(getSuzerain(fid)===lord&&!_pendingVassalOffer&&!_activeVassalOffer,'old bond only '+year);
      check(G._pendingEvent?.def.id==='harvest_bounty'&&G._pendingEvent.ctx.city===G.cities[city.id],'event preserved '+year);
      check(G.cities[city.id].counties.length===COUNTY_DATA[city.id].length,'counties restored '+year);
      if(year==='214')check(G.units[0].status==='halt'&&isUnitOnWater(G.units[0]),'legacy water siege');
      resolveEventChoice(0);
      check(!G._pendingEvent,'event resolved '+year);
      if(year==='190')delete G.diplo[lord+'-'+fid]; // Incomplete legacy reverse entry.
      processFacEconomy();
      check(!getSuzerain(fid)&&!G.factions[fid]._tributePaid,'clean settlement '+year);
    }
  });
});
module.exports={run};
