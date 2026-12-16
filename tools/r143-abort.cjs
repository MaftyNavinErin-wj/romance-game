'use strict';
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r143-abort',async page=>{
  await page.evaluate(()=>{
    const {army,stage,at,tile,roll}=battleFixture;
    const field=tile('plain',p=>p.col>3&&p.row>3&&p.col<HEX_COLS-4&&p.row<HEX_ROWS-4&&hexNeighbors(...at(p)).every(n=>
      !HEX_CITY[hkey(...at(n))]&&getTerrainAt(...at(n))==='plain'&&hexNeighbors(...at(n))
        .every(x=>!HEX_CITY[hkey(...at(x))]&&getTerrainAt(...at(x))==='plain')));
    const check=(ok,msg)=>{if(!ok)throw Error(msg);};
    const dist=(a,b)=>hexDist(...at(a),...at(b));
    const around=hexNeighbors(...at(field));
    const origin=around[0],destination=around.find(p=>dist(p,origin)===2);
    HEX_ROAD[hkey(...at(field))]=HEX_ROAD[hkey(...at(destination))]=true;
    const flank=around.find(p=>dist(p,origin)===2&&dist(p,destination)>0);
    HEX_TERRAIN[hkey(...at(flank))]='forest';
    const mover=army('shu','魏延',3200,{pos:origin,status:'march',hexPath:[field,destination],type:'cavalry'});
    const friend=army('shu','马谡',1800,{pos:field});
    const ambusher=army('wei','夏侯惇',8500,{pos:flank,status:'ambush'});
    stage(friend,ambusher,mover);
    processUnitMovement();
    const order=_pendingBattleConfirms[0];
    check(order?.passage&&order.enemySide[0]===mover&&order.marchContact.hq===field.col&&order.marchContact.hr===field.row,'no crossing contact '+JSON.stringify({origin,field,flank,destination,status:mover.status,path:mover.hexPath,ap:mover._apRemaining,contact:order?.marchContact,passage:order?.passage}));
    check(mover.hq===origin.col&&mover.hr===origin.row,'temporary stacking');
    _showNextBattleConfirm();
    check(_currentBattleConfirm===order,'wrong prompt');
    roll(.01,.5);
    const retreat=_doRetreat2Hex;
    let end;
    _doRetreat2Hex=(u,enemies)=>{
      retreat(u,enemies);
      if(u===mover)end=[u.hq,u.hr];
    };
    try{confirmAmbushAbort();}finally{_doRetreat2Hex=retreat;}
    const report=_battleReports[0];
    check(report?.ambushAbortDetected&&!report.atkWins&&report.atkFac==='shu'&&report.defFac==='wei','wrong field battle');
    check(getUnitTroops(mover)>0&&getUnitTroops(mover)<3200&&getUnitTroops(friend)===1800,'casualties');
    check(end&&mover.hq===end[0]&&mover.hr===end[1],'retreat overwritten');
    check(dist(field,{col:mover.hq,row:mover.hr})===2,'retreat distance '+JSON.stringify({field,end}));
    check(!_currentBattleConfirm&&!_pendingBattleConfirms.length&&_battleReports.length===1,'duplicate resolution');
  });
});
module.exports={run};
