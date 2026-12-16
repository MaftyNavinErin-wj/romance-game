'use strict';
const assert = require('node:assert/strict');
const {battleCase}=require('../r20-battle-fixture.cjs');

const run=battleCase('r78-battle-guards', async page=>{
  const result=await page.evaluate(async()=>{
    const {army,stage,roll,field,at}=battleFixture;
    const ring=hexNeighbors(...at(field));
    const a=army('wei','张辽',3000), b=army('wei','许褚',3000,{pos:ring[1]});
    const d=army('shu','张飞',5400,{pos:ring[0]});
    stage(a,b,d);
    G.autoDuelMode='best';
    roll(.001);
    if(!aiInitiateBattle(d,a))throw Error('no engagement');
    await new Promise(r=>setTimeout(r,50));
    const hover=[];
    for(const id of ['bcBtnFight','bcBtnRetreat']){
      const btn=document.getElementById(id);
      for(const type of ['mouseover','mouseout']){
        btn.dispatchEvent(new MouseEvent(type,{bubbles:true}));
        hover.push(btn.style.background);
      }
    }
    const duel=[_currentBattleConfirm.playerSide.length,_currentBattleConfirm._aiPreDuel?.challengerName,
      document.querySelector('#bcDuelArea').textContent.includes('出阵叫阵')];
    _currentBattleConfirm=null;
    document.getElementById('battleConfirmModal').style.display='none';
    const trials=[];
    for(const type of ['ambush','camp'])for(const win of [false,true]){
      const x=army('wei','张辽',win?4400:2500,{status:type==='ambush'?'ambush':'halt'});
      const y=army('shu','魏延',win?2400:6200,{pos:ring[0],status:type==='camp'?'camp':'halt'});
      stage(x,y);
      roll(type==='camp'?.01:.98,.98);
      const r=type==='camp'?resolveCampBattle([x],[y],'raid','查验',false):resolveAmbush([x],[y],'forest',false);
      const measure=()=>[x,y].map(u=>[getUnitTroops(u),G.genMerit[u.squads[0].genName]||0,u.exp||0]);
      const before=measure();
      _battleReports.push(r);
      _fastForward=true;
      showNextBattleReport();
      showNextBattleReport();
      _fastForward=false;
      trials.push({type,win,actual:r.atkWins??r.ambushWins,before,after:measure()});
    }
    const city=G.cities.shangyong;
    const {q,r}=CITY_MAP.shangyong;
    const attacker=army('wei','张辽',2000,{pos:hexNeighbors(q,r)[0],status:'siege',siegeTarget:city.id});
    const guard=army('shu','马谡',7500,{pos:{col:q,row:r},status:'garrison'});
    stage(attacker,guard);
    if(!hasFacGen('wei','刘晔'))G.generals.wei.push({name:'刘晔'});
    G.genPost['刘晔']=ALL_POSTS[0].name;
    let adjustment;
    const battle=resolveBattle;
    resolveBattle=(att,...args)=>{
      adjustment=att[0].squads[0]._xiaoyi_atk;
      return battle(att,...args);
    };
    try {resolveSiegeBattle([attacker],[guard],city,city.name);} finally {resolveBattle=battle;}
    return {hover,duel,trials,adjustment,clean:!('_xiaoyi_atk' in attacker.squads[0])};
  });
  console.log(JSON.stringify(result));
  assert.deepEqual(result.duel,[2,'张飞',true]);
  assert.notEqual(result.hover[0],result.hover[1]);
  assert.notEqual(result.hover[2],result.hover[3]);
  assert.deepEqual([result.adjustment,result.clean],[1.05,true]);
  for(const r of result.trials){
    assert.equal(r.actual,r.win);
    for(const i of [0,1]){
      const won=(i===0)===r.win, [troops,base]=r.before[i];
      assert.deepEqual(r.after[i],[troops,base+(troops?(won?8:3):0),troops?(won?14:2):0]);
    }
  }
});
module.exports={run};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
