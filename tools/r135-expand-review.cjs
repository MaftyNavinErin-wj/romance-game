'use strict';
// Observations only. Do not include this script in coverage or pin a failure as a baseline.
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r135-expand-review',async page=>{
  const result=await page.evaluate(async ()=>{
    const {army,stage,roll,field}=battleFixture;
    const city=G.cities.xuchang,fac=G.factions.wei;
    const pos={col:CITY_MAP.xuchang.q,row:CITY_MAP.xuchang.r};
    const modal=document.getElementById('expandModal');
    const turn=document.getElementById('btnTurn');
    const rows=[];
    for(const mode of ['cancel','normal','lost','moved','turn']){
      city.fac='wei';
      for(const key of Object.keys(fac.res))fac.res[key]=100000;
      const u=army('wei','张辽',1000,{pos,status:'garrison'});
      stage(u);roll(.5);
      openExpandModal(u.id,0);
      const submit=modal.querySelector('[onclick="confirmExpand()"]');
      if(modal.style.display!=='flex'||!submit||submit.disabled)throw Error('modal not ready');
      if(mode==='turn'){
        const start=G.turn;
        turn.focus();
        const focus=turn===document.activeElement;
        const advance=nextTurn;
        let task;
        try{
          nextTurn=()=>task=advance();
          turn.click();
          if(!task)throw Error('turn button did not dispatch');
          await task;
          rows.push([mode,focus,G.turn-start,modal.style.display,submit.isConnected]);
        }finally{nextTurn=advance;closeExpandModal();}
        continue;
      }
      if(mode==='cancel')closeExpandModal();
      if(mode==='lost')city.fac='shu';
      if(mode==='moved'){u.hq=field.col;u.hr=field.row;u.status='halt';}
      const gold=fac.res.gold,morale=city.morale;
      let error;
      try{confirmExpand();}catch(e){error=e.message;}
      rows.push([mode,gold-fac.res.gold,u.squads[0].maxTroops,city.morale<morale,error||null]);
      closeExpandModal();
    }
    // Fork the same save twice. Let the game allocate both unit IDs and restore slots.
    stage();
    if(!await saveToSlot(1))throw Error('base slot');
    const enemy=army('shu','魏延',1000,{pos:{col:CITY_MAP.chengdu.q,row:CITY_MAP.chengdu.r},status:'garrison'});
    stage(enemy);
    if(!await saveToSlot(2)||!await loadFromSlot(1))throw Error('fork slot');
    const mine=army('wei','张辽',1000,{pos,status:'garrison'});
    stage(mine);
    openExpandModal(mine.id,0);
    const button=modal.querySelector('[onclick="confirmExpand()"]');
    if(!button||!await loadFromSlot(2))throw Error('restore slot');
    const visible=modal.style.display==='flex'&&button.isConnected;
    const gold=G.factions.wei.res.gold;
    if(visible)button.click();
    rows.push(['fork',mine.id,enemy.id,visible,gold-G.factions.wei.res.gold,
      G.units[0].fac,G.units[0].squads[0].maxTroops]);
    return rows;
  });
  console.log('REVIEW',JSON.stringify(result));
});
module.exports={run};
