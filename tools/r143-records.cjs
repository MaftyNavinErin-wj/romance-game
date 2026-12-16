'use strict';
// Deliberately incomplete saved-state references. These are defense checks, not observed saves.
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r143-records',async page=>{
  await page.evaluate(()=>{
    const {army,stage,at}=battleFixture;
    const check=(ok,s)=>{if(!ok)throw Error(s);};
    const id='missing-city',city=G.cities.xuchang,{q,r}=CITY_MAP[city.id];
    const pos=hexNeighbors(q,r).find(p=>!HEX_CITY[hkey(...at(p))]&&getHexMoveCost(...at(p),'heavy')<999&&!isWaterHex(...at(p)));
    const lead=army('wei','张辽',3000,{pos});
    stage(lead);
    const old=G.cities,road=ROAD_ADJ[id],fog=G.fog.shu;
    try{
      const stale={...G.cities.chengdu,id,fac:'shu'};
      G.cities={[id]:stale,[city.id]:city};
      ROAD_ADJ[id]=[city.id];
      check(_aiFrontlineCitiesAgainst('shu','wei')[0]===stale,'frontier');
      check(_aiDeployAnomaly('shu','wei')===0&&_aiCalcThreat('shu','wei')===0,'unknown border');
      const territory=_buildTerritoryMap(),key=hkey(...at(pos)),was=territory[key];
      try{
        G.fog.shu={[key]:FOG_VISIBLE};
        territory[key]={fac:'shu',cityId:id};
        aiDefendResponse('shu');
        check(lead.hq===pos.col&&lead.hr===pos.row,'stale defense');
      }finally{if(was)territory[key]=was;else delete territory[key];}
      stale.fac='wei';
      const ctx={unit:lead,genName:'张辽',fid:'wei'};
      const recall=EVENT_DEFS.find(e=>e.id==='gen_overpowered').choices(ctx)[1];
      check(!recall.disabled&&recall.label.includes('召回述职'),'recall unavailable');
      recall.effect();
      check(lead.status==='march'&&lead.movePath[0]===city.id,'recall ignores unmapped town');
    }finally{
      G.cities=old;
      G.fog.shu=fog;
      if(road)ROAD_ADJ[id]=road;else delete ROAD_ADJ[id];
    }
    const state=GEN_TAGS['张辽'].state;
    try{GEN_TAGS['张辽'].state='missing';check(!isHomeTerrain('张辽','wei'),'unknown home');}
    finally{GEN_TAGS['张辽'].state=state;}
    const name='r143-officer';
    G.generals.rebel=[{name,role:'civil'}];
    G.genLoyalty[name]=60;
    check(!getScenarioFactions().includes('rebel'),'unexpected scenario');
    setStrategist('rebel',name);
    check(G.factions.rebel.strategist===name&&G.genLoyalty[name]===65,'off-scenario appointment');
  });
});
module.exports={run};
