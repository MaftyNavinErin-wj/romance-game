'use strict';
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r143-contact',async page=>{
  await page.evaluate(()=>{
    const {army,stage,at,roll}=battleFixture;
    const check=(ok,msg)=>{if(!ok)throw Error(msg);};
    const city=G.cities.shangyong,{q,r}=CITY_MAP[city.id];
    const gate=hexNeighbors(q,r).find(p=>!HEX_CITY[hkey(...at(p))]&&!isWaterHex(...at(p))&&getHexMoveCost(...at(p),'heavy')<999);
    city.fac='shu';city.garrison=5000;
    const lead=army('wei','张辽',6000,{pos:gate,status:'siege',siegeTarget:city.id});
    const guard=army('shu','魏延',4000,{pos:{col:q,row:r},status:'garrison'});
    stage(lead,guard);
    const explicit={playerSide:[lead],enemySide:[guard],siegeBattle:true,siegeLeader:lead,
      siegeCity:city,siegeDefFac:city.fac,playerIsAttacker:true};
    check(refreshBattleConfirm(explicit),'live order');
    cancelSiege(lead.id);
    check(lead.status==='halt'&&!lead.siegeTarget,'cancel siege');
    autoResolvePendingBattle(explicit);
    check(!_battleReports.length&&city.garrison===5000,'cancelled order charged');
    _fastForward=true;
    try{check(aiInitiateBattle(lead,guard),'fresh adjacent attack');}
    finally{_fastForward=false;}
    const contact=_pendingBattleConfirms.shift();
    check(contact?.siegeAggressor===lead&&!contact.siegeLeader,'contact siege path');
    check(refreshBattleConfirm(contact),'halt allowed at fresh contact');
    for(const change of [{_retreatedThisTurn:true},{hq:q+6,hr:r},{status:'ambush'}]){
      const original={...lead};
      Object.assign(lead,change);
      autoResolvePendingBattle({...contact});
      check(!_battleReports.length&&city.garrison===5000,'invalid contact '+JSON.stringify(change));
      Object.assign(lead,original,{_retreatedThisTurn:false});
    }
    roll(.45);
    autoResolvePendingBattle(contact);
    check(_battleReports.length===1&&_battleReports[0].playerWasAttacker===true,'valid contact');
  });
});
module.exports={run};
