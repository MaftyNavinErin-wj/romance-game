'use strict';
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r135-orders',async page=>{
  await page.evaluate(()=>{
    const {army,stage,field,at,tile,roll}=battleFixture;
    const eq=(a,b,label)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(label+' '+JSON.stringify(a));};
    const next=hexNeighbors(...at(field))[0];
    const me=army('wei','曹仁',1000),friend=army('wei','张辽',3000,{pos:next});
    const foe=army('shu','马超',5000,{pos:next});
    stage(me,friend);
    const manual=()=>getFriendlyPassageStop(me,[next],99,'heavy',false);
    eq(manual(),'wait','no landing');
    _fastForward=true;
    try{
      eq(manual(),'blocked','fast-forward does not leave a pending wait');
      me._marchTarget={...next,unitId:friend.id,fac:'shu'};
      const reason=getMarchTargetInvalidReason(me,next);
      eq(reason,'目标部队已非原敌对目标','target switched sides');
      me.hexPath=[next];
      invalidatePlayerMarch(me,reason);
      eq(me.hexPath,[],'stale target clears order');
    }finally{_fastForward=false;}
    stage(me);
    eq(manual(),null,'free landing');
    stage(me,friend,foe);
    eq(getFriendlyPassageStop(foe,[field],99,'heavy',false),'blocked','visible hostile');
    const water=tile('water');
    if(!water)throw Error('water fixture missing');
    friend.hq=water.col;friend.hr=water.row;
    stage(me,friend);
    eq(getFriendlyPassageStop(me,[water],99,'heavy',false),'wait','embark collision');
    const city=G.cities.chengdu;
    const conf={playerSide:[me],enemySide:[foe],siegeBattle:true,siegeCity:city,
      siegeDefFac:'wu',nodeLabel:'成都',playerIsAttacker:true};
    const snapshot=()=>JSON.stringify([city,G.units,_battleReports,G.factions.wei.res,G.factions.shu.res]);
    stage(me,foe);
    const before=snapshot();
    autoResolvePendingBattle(conf);
    eq(snapshot()===before,true,'city changed before attack');
    autoResolvePendingBattle({...conf,siegeDefFac:city.fac,playerSide:[]});
    eq(snapshot()===before,true,'no attackers');
    autoResolvePendingBattle({...conf,siegeDefFac:city.fac,playerSide:[friend]});
    eq(snapshot()===before,true,'water attacker excluded');
    stage();
    sortieFromCity('gone');sortieFromCity('chengdu');
    const {q:col,r:row}=CITY_MAP.chengdu;
    const guard=army('shu','魏延',3000,{pos:{col,row},status:'garrison'});
    stage(guard);
    sortieFromCity('chengdu');
    eq([_battleReports.length,guard.status,guard.squads[0].troops],[0,'garrison',3000],'no siege');
    eq(_aiFindAmbushHex(guard,me,'gone','shu'),null,'absent defence target');
    const inventory=JSON.stringify([G.units,G.factions]);
    for(const action of [aiSelectTargets,aiExecuteOrders,aiDoRecruit,aiDoDisband,_aiCalcBudget])action('gone');
    eq([_aiGetThreatMatrix('gone').highestThreat,_aiShouldReview('gone')],[0,true],'absent faction');
    eq(inventory===JSON.stringify([G.units,G.factions]),true,'no cross-faction mutation');
    const opponent=army('wei','曹仁',20000);
    stage(guard,opponent);roll(.5);
    const find=_aiFindAmbushHex;
    try{
      // Only substitute the proposed tile. Combat estimates and affordability run normally.
      for(const terrain of ['plain','road','water','hill']){
        _aiFindAmbushHex=()=>({...field,terrain});
        Object.assign(G.factions.shu.res,{gold:9999,wood:9999});
        eq(_aiChooseDefensePosture(guard,'shu',[opponent]),'camp',terrain+' adequate resources');
        G.factions.shu.res.wood=0;
        eq(_aiChooseDefensePosture(guard,'shu',[opponent]),'halt',terrain+' no wood');
      }
    }finally{_aiFindAmbushHex=find;}
    const fac=G.factions.shu;
    fac._aiBudget={military:10000};
    const budget=()=>[fac._aiBudget.military,fac.res.gold,guard.squads.length];
    stage(guard);
    for(const room of [0,499]){
      guard.squads[0].maxTroops=getUnitMax('shu')-room;
      const base=budget();
      aiDoAddSquad('shu');eq(budget(),base,'insufficient space');
    }
    stage(...Array.from({length:MAX_FIELD_UNITS_ABS},()=>army('shu','魏延',1000)));
    city.recruitedThisTurn=false;
    const base=budget();
    eq(_execRecruit('shu',{city:'chengdu'}),false,'field cap');
    eq(budget(),base,'no charge at cap');
  });
});
module.exports={run};
