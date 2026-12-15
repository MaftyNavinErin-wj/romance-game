'use strict';
const assert=require('node:assert/strict');
const {battleCase}=require('../r20-battle-fixture.cjs');
const run=battleCase('r78-settlement',async page=>{
  const result=await page.evaluate(()=>{
    const {army,stage,at,field,tile,roll}=battleFixture;
    const near=p=>hexNeighbors(...at(p));
    const gate=id=>({col:CITY_MAP[id].q,row:CITY_MAP[id].r});
    const land=p=>!HEX_CITY[hkey(...at(p))]&&getTerrainAt(...at(p))==='plain';
    const ai=[];
    const orig=_applySiegeAftermath;
    try{
      for(const [owner,mil,claim] of [['wei',30,'none'],['wei',31,'strong'],['wei',60,'none'],['rebel',61,'none']]){
        G.playerFac=G.selFac='wei';initGame('214');
        const city=G.cities.xuchang;
        Object.assign(city,{fac:owner,garrison:50});
        const a=army('shu','关羽',6500,{pos:near(gate(city.id)).find(land),status:'siege',siegeTarget:city.id});
        stage(a);
        G.factions.shu.ethos.military=mil;
        G._warClaimStrength={['shu-'+owner]:claim};
        const actions=[];
        _applySiegeAftermath=(...args)=>{actions.push(args);return orig(...args);};
        roll(.99);
        const r=resolveSiegeBattle([a],[],city,city.name);
        ai.push({owner,mil,claim,won:r.atkWins,actions,now:city.fac,buff:city._yibingBuff?.expiresAt??null,
          turn:G.turn,occupied:city.occupied,pending:G._pendingSiegeAftermath?.length??0});
      }
    }finally{_applySiegeAftermath=orig;}
    initGame('214');
    const city=G.cities.jianye;
    const skills=[];
    for(const name of ['甘宁','郝昭']){
      const a=army('wei','曹仁',200,{pos:near(gate(city.id)).find(p=>!isWaterHex(...at(p))),status:'siege',siegeTarget:city.id});
      const d=army('wu',name,6500,{pos:gate(city.id),status:'garrison'});
      stage(a,d);roll(.99);
      const r=resolveSiegeBattle([a],[d],city,city.name);
      skills.push([r.atkWins,r.skillLogs.map(s=>s.name),!!d.squads[0]._defBonus]);
    }
    const water=p=>getTerrainAt(...at(p))==='water'&&!HEX_CITY[hkey(...at(p))];
    const sea=tile('water',p=>near(p).some(water));
    const first=army('wu','甘宁',6000,{pos:sea});
    const second=army('shu','魏延',3800,{pos:near(sea).find(water),_retreatedThisTurn:true});
    stage(first,second);roll(.98);
    _resolveBattleEngagement([first],[second],'水上');
    const naval=[_pendingBattleAnimations.length,_pendingBattleAnimations[0]?.kind,
      _pendingBattleAnimations[0]?.report===_battleReports[0],_battleReports[0]?.isNaval,
      [first,second].every(u=>!u._isNavalBattle&&u.squads.every(s=>!s._navalApt&&s.type==='heavy'))];
    const guards=[];
    G.diplo['wei-shu'].status=G.diplo['shu-wei'].status='enemy';
    for(const change of ['valid','removed','camp','distant','invalidLeader','lastGone','changedOwner','moved']){
      const a=army('wei','张辽',5000,{pos:field});
      const d=army('shu','魏延',1800,{pos:near(field)[0]});
      stage(a,d);
      const conf={playerSide:[a],enemySide:[d],playerIsAttacker:true,fieldContact:{attacker:a,target:d}};
      if(change==='removed')G.units.shift();
      if(change==='camp')d.status='camp';
      if(change==='distant'){
        const p=near(field)[2];
        G.units.push(army('shu','马谡',800,{pos:p}));
        conf.enemySide.push(G.units.at(-1));
        Object.assign(d,{hq:34,hr:38});
      }
      if(['invalidLeader','lastGone','changedOwner','moved'].includes(change)){
        delete conf.fieldContact;
        Object.assign(conf,{siegeBattle:true,siegeCity:G.cities.shangyong,siegeDefFac:'shu',siegeAggressor:a});
        if(change==='lastGone')G.units.shift();
        if(change==='changedOwner')conf.siegeDefFac='wu';
        if(change==='invalidLeader')conf.siegeLeader=a;
      }
      guards.push([change,refreshBattleConfirm(conf)]);
    }
    const liu=army('shu','刘备',200,{pos:field});
    const rival=army('wei','张辽',5000,{pos:near(field)[0]});
    stage(liu,rival);roll(.2);
    const ret=calcRetreatResult([liu],[rival]);
    return {ai,skills,naval,guards,ret};
  });
  console.log(JSON.stringify(result));
  for(const [i,r] of result.ai.entries()){
    assert.deepEqual([r.won,r.now,r.pending],[true,'shu',0]);
    assert.deepEqual(r.actions,[['xuchang','shu',['pacify','loot','loot','massacre'][i]]]);
    assert.equal(r.buff,i===1?r.turn+9:null);
    assert.equal(r.occupied,[27,3,27,3][i]);
  }
  for(const [i,[won,names,bonus]] of result.skills.entries()){
    assert.deepEqual([won,bonus,names.includes('坐断'),names.includes('拒蜀')],[false,false,true,i===1]);
  }
  assert.deepEqual(result.naval,[1,'naval',true,true,true]);
  assert.deepEqual(result.guards.map(x=>x[1]),[true,false,false,false,false,false,false,false]);
  assert.equal(result.ret.canRetreat,true);
});
module.exports={run};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
