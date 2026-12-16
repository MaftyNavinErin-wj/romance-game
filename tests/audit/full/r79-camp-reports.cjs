'use strict';
const assert=require('node:assert/strict');
const {battleCase}=require('../r20-battle-fixture.cjs');
const run=battleCase('r79-camp-reports',async page=>{
  const rows=await page.evaluate(async()=>{
    const {field,at,army,stage,roll}=battleFixture;
    const site=hexNeighbors(...at(field))[0];
    const rows=[];
    _playCampBattleAnim=async()=>{};
    for(const mode of ['assault','raid']) for(const kind of ['capture','death','none','loss']){
      G.playerFac=G.selFac='wei';
      initGame('214');
      G.diplo['wei-shu'].status=G.diplo['shu-wei'].status='enemy';
      _fastForward=false;
      _aiBattleProcessedThisTurn.clear();
      const attacker=army('wei','贾诩',kind==='loss'?100:6500,{_apRemaining:6});
      const defender=army('shu','马谡',kind==='loss'?6500:100,{pos:site,status:'camp'});
      stage(attacker,defender);
      if(kind==='death')checkWounded('马谡');
      roll(.99);
      updateFog('wei');
      renderAll();
      for(const u of [attacker,defender]){
        const marker=document.querySelector('#unitsLayer g[onclick^="onUnitLeftClick(\''+u.id+'\',"]');
        marker.dispatchEvent(new MouseEvent('click',{bubbles:true}));
      }
      await new Promise(r=>setTimeout(r,170));
      if(!_currentBattleConfirm?.campBattle)throw Error('no camp choice');
      roll(.02,kind==='death'?.02:kind==='none'?.99:.20);
      document.getElementById(mode==='raid'?'bcBtnRetreat':'bcBtnFight').click();
      for(let i=0;i<100&&!_currentBattleReport;i++)await new Promise(r=>setTimeout(r,25));
      const r=_currentBattleReport;
      const body=document.getElementById('brBody').textContent;
      rows.push({mode:r.mode,kind,won:r.atkWins,hit:r.raidSuccess,dead:G.deadGenerals?.has('马谡')||false,
        deaths:r.deathReports||[],captures:r.captureReports||[],queue:(G._pendingPrisoners||[]).map(p=>p.name),
        shown:body.match(/(?:马谡|贾诩) (?:被俘[^。⛓💀]{1,5}|阵亡（永久）)/g)||[],
        lost:[attacker,defender].map(u=>!G.units.includes(u)),early:showNextPrisonerModal()});
      closeBattleModal();
      if(kind==='capture'){
        for(let i=0;i<100&&document.getElementById('prisonerModal')?.style.display!=='flex';i++)await new Promise(r=>setTimeout(r,25));
        const btn=document.querySelector('#prisonerModal button[onclick^="playerDisposePrisoner(\'release\'"]');
        if(!btn) throw Error('missing release');
        btn.click(); btn.click();
        if(G._pendingPrisoners.length) throw Error('release unresolved');
      }
    }
    return rows;
  });
  console.log(JSON.stringify(rows));
  assert.equal(rows.length,8);
  for(const r of rows){
    const info=JSON.stringify(r);
    if(r.mode==='raid')assert.equal(r.hit,true,info);
    assert.deepEqual([r.won,r.dead,r.early,r.lost],[r.kind!=='loss',r.kind==='death',false,[r.kind==='loss',r.kind!=='loss']],info);
    assert.deepEqual(r.queue,r.kind==='capture'?['马谡']:[],info);
    assert.deepEqual(r.deaths,r.dead?['马谡']:[],info);
    if(r.kind==='loss'){
      assert.equal(r.captures[0]?.name,'贾诩',info);
      assert.ok(['release','surrender','execute'].includes(r.captures[0].action),info);
    }else assert.deepEqual(r.captures,r.kind==='capture'?[{name:'马谡',action:'pending'}]:[],info);
    assert.equal(r.shown.length,r.kind==='none'?0:1,info);
  }
});
module.exports={run};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
