'use strict';
// Diagnostic only. A controlled, in-memory pair of saves with different armies.
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
async function run(launch){
  for(const [modal,action] of [['expandModal','confirmExpand'],['addSquadModal','confirmAddSquad'],
    ['recruitModal','confirmRecruit'],['genericModal','_confirmRedeploy']]){
    await battleCase('r135-slot-'+action,async page=>{
      const row=await page.evaluate(async ([modal,action])=>{
        const {army,stage}=battleFixture;
        const spot=id=>({col:CITY_MAP[id].q,row:CITY_MAP[id].r});
        stage();
        const c=G.cities.xuchang;
        c.recruitedThisTurn=false;
        for(const k of Object.keys(G.factions.wei.res))G.factions.wei.res[k]=100000;
        const gen=_getIdleGens('wei').find(g=>g.name!=='张辽').name;
        c.billetPool=modal==='genericModal'?[{genName:gen,type:'heavy',troops:1000,maxTroops:1000,level:3,readyTurn:G.turn}]:[];
        if(!await saveToSlot(1))throw Error('base slot');
        stage(army('shu','魏延',1000,{pos:spot('chengdu'),status:'garrison'}));
        c.fac='shu';
        if(!await saveToSlot(2)||!await loadFromSlot(1))throw Error('fork');
        const mine=army('wei','张辽',1000,{pos:spot('xuchang'),status:'garrison'});
        stage(mine);
        if(modal==='expandModal')openExpandModal(mine.id,0);
        if(modal==='addSquadModal'){openAddSquadModal(mine.id);asPickGen(gen);asPickType('light');}
        if(modal==='recruitModal'){openRecruitModal('xuchang');rmPickGen('main',gen);rmPickType('main','light');}
        if(modal==='genericModal')openRedeployModal('xuchang',0);
        const panel=document.getElementById(modal);
        const submit=panel.querySelector('[onclick="'+action+'()"]');
        if(!submit||submit.disabled||panel.style.display!=='flex')throw Error('no submit '+modal);
        window.confirm=()=>true;
        showSaveLoadPanel('load');
        await _refreshSlotList();
        document.querySelector('.save-slot[data-slot="2"]').click();
        await _onSlotLoad();
        if(G.cities.xuchang.fac!=='shu')throw Error('slot not loaded');
        const before=G.factions.wei.res.gold;
        const visible=panel.style.display==='flex'&&submit.isConnected;
        if(visible)submit.click();
        return [modal,visible,before-G.factions.wei.res.gold,
          G.units.map(u=>[u.fac,u.id,u.squads.map(s=>s.maxTroops)])];
      },[modal,action]);
      console.log('REVIEW',JSON.stringify(row));
    })(launch);
  }
}
module.exports={run};
