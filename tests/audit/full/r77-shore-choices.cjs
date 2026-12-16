'use strict';
const assert=require('node:assert/strict');
const {battleCase}=require('../r20-battle-fixture.cjs');

const run=battleCase('r77-shore-choices',async page=>{
  const rows=await page.evaluate(async()=>{
    const {at,army,stage,roll,tile}=battleFixture;
    _playBattleCollisionAnim=_playNavalBattleAnim=_playDuelPreludeAnim=async()=>{};
    runAI=async()=>{};
    rollEventsV2=()=>{};
    const rows=[];
    for(const attack of ['plain','water']) for(const defense of ['plain','water']){
      let dest;
      const source=tile(attack,p=>{
        dest=hexNeighbors(...at(p)).find(q=>!HEX_CITY[hkey(...at(q))]&&getTerrainAt(...at(q))===defense);
        return !!dest;
      });
      for(const ownAttack of [true,false]) for(const die of [.01,.2,.3,.5,.99,null]){
        G.playerFac=G.selFac='wei';
        initGame('214');
        _fastForward=false;
        const own=army('wei','张辽',die===null?5100:1600,{pos:ownAttack?source:dest,_apRemaining:0});
        const other=army('shu','魏延',4900,{pos:ownAttack?dest:source,_apRemaining:0,_aiRole:'defend'});
        const [a,d]=ownAttack?[own,other]:[other,own];
        stage(a,d);
        G.diplo['wei-shu'].status=G.diplo['shu-wei'].status='enemy';
        _aiBattleProcessedThisTurn.clear();
        for(const fid of ['wei','shu']) Object.assign(G.factions[fid].res,{gold:1000,wood:500});
        updateFog('wei');
        renderAll();
        roll(die??.99);
        const clickMarker=u=>{
          const marker=document.querySelector('#unitsLayer g[onclick^="onUnitLeftClick(\''+u.id+'\',"]');
          if(!marker)throw Error('missing unit '+JSON.stringify([u.id,u.hq,u.hr,attack,defense]));
          marker.dispatchEvent(new MouseEvent('click',{bubbles:true}));
        };
        if(ownAttack){
          clickMarker(own);
          if(G.selUnitId!==own.id)throw Error('failed to select army');
          clickMarker(other);
          await new Promise(r=>setTimeout(r,160));
        } else aiInitiateBattle(other,own);
        if(!_currentBattleConfirm)throw Error('missing decision '+JSON.stringify([attack,defense,ownAttack,die]));
        const button=id=>document.getElementById(id);
        const fire=button('bcNavalFireCheck');
        const choice=G._pendingRetreatResult.retreatResult;
        const row={attack,defense,ownAttack,die,choice,
          disabled:button('bcBtnRetreat').disabled,naval:button('bcLocation').textContent.includes('水战'),
          offered:!!fire,initial:[a.id,d.id]};
        if(fire)fire.click();
        roll(.99);
        button('bcBtnRetreat').click();
        row.blocked=!!_currentBattleConfirm;
        if(row.blocked)button('bcBtnFight').click();
        await new Promise(r=>setTimeout(r,0));
        const reports=[..._battleReports,...(_currentBattleReport?[_currentBattleReport]:[])];
        const report=reports[0];
        const res=f=>[G.factions[f].res.gold,G.factions[f].res.wood];
        Object.assign(row,{count:reports.length,goldWood:[res('wei'),res('shu')],
          report:report&&[report.type,!!report.isNaval,!!report.fireResult,...report._atkUnitIds,...report._defUnitIds],
          troops:[getUnitTroops(own),getUnitTroops(other)],types:[a,d].map(u=>u.squads[0].type),
          temporary:[a,d].some(u=>u._isNavalBattle||u.squads.some(s=>s._navalApt)),
          retreat:!!own._retreatedThisTurn,ap:own._apRemaining});
        if(report){
          showNextBattleReport();
          if(!_currentBattleReport)throw Error('report not displayed');
          closeBattleModal();
        }
        await fastForwardTurns(1);
        row.after=[G.turn,_pendingBattleConfirms.length,_battleReports.length,!!_currentBattleReport,!!_currentBattleConfirm];
        rows.push(row);
      }
    }
    return rows;
  });
  assert.equal(rows.length,48);
  console.log(JSON.stringify(rows));
  for(const row of rows){
    const desc=JSON.stringify(row), naval=row.defense==='water',fire=naval&&row.ownAttack;
    // At zero AP the tired heavy infantry have 1 effective AP on land and 2 on water.
    const home=row.ownAttack?row.attack:row.defense;
    const [full,escape]=row.attack===row.defense?[.15,.60]:home==='water'?[.40,.85]:[.05,.30];
    const choice=row.die===null?null:row.die<full?'full':row.die<escape?'partial':'failed';
    const battle=choice==='failed'||choice===null;
    assert.deepEqual([row.naval,row.offered,row.choice,row.disabled,row.blocked,row.count],
      [naval,fire,choice,battle,battle,Number(battle)],desc);
    assert.deepEqual(row.types,['heavy','heavy'],desc);
    assert.equal(row.temporary,false,desc);
    assert.deepEqual(row.goldWood,[fire&&battle?[700,300]:[1000,500],[1000,500]],desc);
    if(battle)assert.deepEqual(row.report,['battle',naval,fire,...row.initial],desc);
    else {
      assert.equal(row.retreat,true,desc);
      assert.equal(row.troops[1],4900,desc);
      if(choice==='partial')assert.ok(row.troops[0]>0 && row.troops[0]<1600,desc);
      else assert.equal(row.troops[0],1600,desc);
      assert.equal(row.ap,0,desc);
    }
    assert.deepEqual(row.after,[2,0,0,false,false],desc);
  }
});
module.exports={run};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
