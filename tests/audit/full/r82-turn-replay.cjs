'use strict';
const assert=require('node:assert/strict');
const {battleCase}=require('../r20-battle-fixture.cjs');
const run=battleCase('r82-turn-replay',async page=>{
  const r=await page.evaluate(async()=>{
    const {army,stage,roll,field,at}=battleFixture;
    const city=id=>({col:CITY_MAP[id].q,row:CITY_MAP[id].r});
    const reset=()=>{
      G.playerFac=G.selFac='shu';
      initGame('214');
      roll(.99);
      runAI=async()=>{};
      runRebelAI=rollEventsV2=()=>{};
      sleep=async()=>{};
      _fastForward=false;
    };
    reset();
    if(!await saveToSlot(3))throw Error('initial save failed');
    const interrupts=[];
    for(const delay of [350,250]){
      let restored=false;
      sleep=async ms=>{
        if(ms===delay && !restored) restored=await loadFromSlot(3);
      };
      await nextTurn();
      interrupts.push([restored,G.turn,document.getElementById('btnTurn').disabled]);
    }
    reset();
    G.turn=36;
    const year=G.year;
    const guard=army('shu','魏延',2400,{pos:city('chengdu'),mobilizingTurns:2});
    const remnant=army('shu','马谡',15,{pos:city('chengdu')});
    const hold=army('shu','黄忠',1500,{pos:field,hexPath:[hexNeighbors(...at(field))[0]]});
    guard._starvWatch={targetId:hold.id,expireTurn:36};
    stage(guard,remnant,hold);
    G.selUnitId=remnant.id;
    G._threatBonus={shu:{wei:5}};
    G.courtDecrees=[{fid:'shu',buffKey:'goldProd',expiresAt:37},{fid:'shu',buffKey:'foodProd',expiresAt:38}];
    const join=G.genPendingPool.find(g=>g._pendingFac==='shu');
    const other=G.genPendingPool.find(g=>g._pendingFac!=='shu'&&G.generals[g._pendingFac]);
    const name=join.name;
    join.minTurn=other.minTurn=37;
    G.genStatBase[name]={com:join.com,war:join.war,int:join.int,pol:join.pol};
    G.genStatExp[name]={com:1,war:2,int:3,pol:4};
    G.genAptExp[name]={heavy:3};
    G.genFactionMod[name]=7;
    G.genChronicle[name]=[];
    G._pendingEnvoyIntel=[{targetFid:'wei',turn:36}];
    const observed=[];
    runAI=async()=>{observed.push(guard._apRemaining);};
    await nextTurn();
    const state={turn:G.turn,year:G.year-year,selected:G.selUnitId,removed:!G.units.includes(remnant),
      watch:!!guard._starvWatch,unit:guard.status,observed,joined:G.genJoinTurn[name],progress:[
        G.genStatExp[name].pol,G.genAptExp[name].heavy,G.genFactionMod[name]],
      court:!!(window._pendingCourtCouncil || _activeCourtCouncil),
      deferred:G._pendingEnvoyIntel.map(q=>q.targetFid)};
    await nextTurn();
    const blocked=G.turn;
    reset();
    G._pendingEnvoyIntel=[{targetFid:'wei',turn:1}];
    await nextTurn();
    const target=G._activeEnvoyIntel?.targetFid;
    await nextTurn();
    const envoy=[target,G.turn,G._pendingEnvoyIntel.length];
    reset();
    G._victoryShown=true;
    await nextTurn();
    const victory=G.turn;
    G._victoryShown=false;
    G.genPendingPool=[];
    const effects=[];
    const resupply=checkResupply;
    checkResupply=()=>{
      resupply();
      const def={id:'ledger',name:'验收',category:'test',icon:'',cooldown:3,oneTime:false,
        choices:()=>[{disabled:false,effect:()=>effects.push(G.turn)}]};
      G._pendingEvent={def,ctx:{fid:'shu',city:G.cities.chengdu},fid:'shu'};
    };
    await fastForwardTurns(1);
    return {interrupts,state,blocked,envoy,victory,effects,finished:G.turn};
  });
  console.log(JSON.stringify(r));
  assert.deepEqual(r.interrupts,[[true,1,false],[true,1,false]]);
  assert.deepEqual(r.state,{turn:37,year:1,selected:null,removed:true,watch:false,unit:'garrison',
    observed:[0],joined:37,progress:[4,3,7],court:true,deferred:['wei']});
  assert.deepEqual(r.envoy,['wei',2,0]);
  assert.deepEqual([r.blocked,r.victory,r.effects,r.finished],[37,1,[2],2]);
});
module.exports={run};
