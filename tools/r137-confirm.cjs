'use strict';
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r137-stale-orders',async page=>{
  await page.evaluate(()=>{
    const {army,stage,field}=battleFixture;
    const city=G.cities.xuchang,fac=G.factions.wei;
    const pos={col:CITY_MAP.xuchang.q,row:CITY_MAP.xuchang.r};
    const other=Object.values(G.cities).find(c=>c!==city&&c.fac==='wei'&&CITY_MAP[c.id]);
    for(const k of Object.keys(fac.res))fac.res[k]=100000;
    const snapshot=()=>JSON.stringify([G.units,G.cities,fac.res,G.genRetainers]);
    const unchanged=(action,label)=>{
      const before=snapshot();action();
      if(snapshot()!==before)throw Error(label);
    };
    for(const mode of ['lost','moved','transferred','halt','foreign','mustering','replaced']){
      city.fac='wei';
      const unit=army('wei','张辽',1000,{pos,status:'garrison'});
      stage(unit);
      const sq=unit.squads[0];
      const gen=_getIdleGens('wei')[0].name;
      openExpandModal(unit.id,0);
      openAddSquadModal(unit.id);asPickGen(gen);asPickType('light');
      if(_ex.unitId!==unit.id||_as.unitId!==unit.id)throw Error('orders not prepared');
      if(mode==='lost')city.fac='shu';
      if(mode==='moved')Object.assign(unit,{hq:field.col,hr:field.row});
      if(mode==='transferred')Object.assign(unit,{hq:CITY_MAP[other.id].q,hr:CITY_MAP[other.id].r});
      if(mode==='halt')unit.status='halt';
      if(mode==='foreign')unit.fac='shu';
      if(mode==='mustering')sq._musterTarget=2000;
      if(mode==='replaced')unit.squads[0]={...sq,genName:'曹仁'};
      unchanged(()=>{renderExpandModal();confirmExpand();confirmExpand();},mode+' expansion');
      if(mode!=='replaced')unchanged(()=>{renderAddSquadModal();confirmAddSquad();},mode+' addition');
      closeAddSquadModal();
      if(mode==='foreign')unchanged(()=>{openExpandModal(unit.id,0);confirmExpand();},'enemy in friendly city');
    }
    stage();city.fac='wei';
    const gen=_getIdleGens('wei')[0].name;
    for(const mode of ['lost','cooldown','missing']){
      city.fac='wei';city.recruitedThisTurn=false;
      openRecruitModal(city.id);rmPickGen('main',gen);rmPickType('main','light');
      if(mode==='lost')city.fac='shu';
      if(mode==='cooldown')city.recruitedThisTurn=true;
      if(mode==='missing')delete G.cities.xuchang;
      unchanged(confirmRecruit,'stale recruitment '+mode);
      G.cities.xuchang=city;
    }
    city.billetPool=[{genName:gen,type:'heavy',troops:1000,maxTroops:1000,level:3,readyTurn:G.turn}];
    for(const mode of ['lost','cancel','busy']){
      city.fac='wei';openRedeployModal(city.id,0);
      if(mode==='cancel')closeModal();
      if(mode==='lost')city.fac='shu';
      if(mode==='busy')stage(army('wei',gen,1000));
      unchanged(_confirmRedeploy,'stale redeployment '+mode);
    }
  });
});
module.exports={run};
