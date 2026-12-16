'use strict';
const assert=require('node:assert/strict');
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
async function run(launch){
  for(const [modal,action] of [['expandModal','confirmExpand'],['addSquadModal','confirmAddSquad'],
    ['recruitModal','confirmRecruit'],['genericModal','_confirmRedeploy']]){
    await battleCase('r137-slot-'+action,async page=>{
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
        const stillEditing=()=>panel.style.display==='flex'&&submit.isConnected;
        if(await loadFromSlot(8)||!stillEditing())throw Error('missing slot discarded edit');
        window.confirm=()=>false;
        showSaveLoadPanel('load');
        await _refreshSlotList();
        document.querySelector('.save-slot[data-slot="2"]').click();
        await _onSlotLoad();
        if(G.cities.xuchang.fac!=='wei'||!stillEditing())throw Error('cancel discarded edit');
        window.confirm=()=>true;
        await _onSlotLoad();
        if(G.cities.xuchang.fac!=='shu'||G.units[0].id!==mine.id)throw Error('slot not loaded or ids differ');
        const state=()=>JSON.stringify([G.units,G.factions.wei.res,G.cities.xuchang,G.cities.chengdu]);
        const before=state(),closed=panel.style.display==='none';
        submit.click();
        window[action]();
        const unchanged=state()===before;
        // Re-select a safe original slot. A second restoration must also clear live same-owner orders.
        if(!await loadFromSlot(1))throw Error('original slot');
        const again=army('wei','张辽',1000,{pos:spot('xuchang'),status:'garrison'});
        stage(again);
        if(!await saveToSlot(3))throw Error('same owner slot');
        openExpandModal(again.id,0);
        if(!await loadFromSlot(3))throw Error('same owner load');
        const clean=state();
        confirmExpand();
        if(clean!==state())throw Error('same army id replay');
        const generic=document.getElementById('genericModal');
        document.getElementById('genericModalBody').textContent='其他事件';
        generic.style.display='flex';
        const turn=document.getElementById('btnTurn');
        turn.remove();
        const fast=document.createElement('button');
        fast.id='btnFastForward';fast.disabled=true;document.body.append(fast);
        _resetTurnOverlay();
        if(generic.style.display!=='flex'||fast.disabled)throw Error('unrelated modal or turn reset');
        const cash=G.factions.wei.res.gold;
        openExpandModal(again.id,0);
        confirmExpand();
        return [closed,unchanged,G.factions.wei.res.gold<cash,G.units[0].squads[0].maxTroops];
      },[modal,action]);
      assert.deepEqual(row,[true,true,true,2000]);
    })(launch);
  }
}
module.exports={run};
