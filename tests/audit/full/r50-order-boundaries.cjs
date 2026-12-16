'use strict';

// State changes between an order and execution, distinct from legal combinations chosen by AI.
const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r50-order-boundaries',async page=>{
  const rows=await page.evaluate(()=>{
    const {army,stage,roll,field,at}=battleFixture;
    const rows=[];
    roll(0.5);
    _fastForward=true;
    const player=G.playerFac;
    const city=G.cities.huiji;
    const center=CITY_MAP[city.id];
    const ring=hexNeighbors(center.q,center.r);
    const land=ring.find(p=>!isWaterHex(...at(p)) && getHexMoveCost(...at(p),'heavy')<999);
    const water=ring.find(p=>isWaterHex(...at(p)));
    for(const mode of ['player','ai'])for(const kind of ['truce','retreated','empty','water','far']){
      G.playerFac=mode==='ai'?'wu':player;
      Object.assign(city,{fac:'shu',garrison:2000,siegeDecay:0.90});
      G.diplo['wei-shu'].status=G.diplo['shu-wei'].status=kind==='truce'?'truce':'enemy';
      const unit=army('wei','张辽',kind==='empty'?0:5000,{
        pos:kind==='far'?field:kind==='water'?water:land,
        status:'siege',siegeTarget:city.id,_siegeTurnCount:2,_retreatedThisTurn:kind==='retreated'});
      const second=ring.find(p=>p!==land && !isWaterHex(...at(p)) && getHexMoveCost(...at(p),'heavy')<999);
      if(!land || !water || !second)throw Error('Missing coastal positions');
      const wing=army('wei','曹仁',1600,{pos:second});
      stage(unit,wing);
      if(mode==='ai')aiDoSiege('wei');
      else launchSiegeAttack(unit.id);
      rows.push([mode,kind,_battleReports.length,_pendingBattleConfirms.length,city.garrison,
        unit._siegeTurnCount,unit.status]);
    }
    G.playerFac=player;
    for(const kind of ['ordinary','ambush','empty','far','truce']){
      G.diplo['wei-shu'].status=G.diplo['shu-wei'].status=kind==='truce'?'truce':'enemy';
      const unit=army('wei','张辽',4000);
      const guard=army('shu','赵云',kind==='empty'?0:3000,{pos:kind==='far'?land:hexNeighbors(...at(field))[0],
        status:kind==='ambush'?'ambush':'halt'});
      stage(unit,guard);
      rows.push(['contact',kind,!!collectPlayerContact(unit,guard)]);
    }
    G.diplo['wei-shu'].status=G.diplo['shu-wei'].status='enemy';
    for(const kind of ['field','owned','same','rebel']){
      // The owned-city case isolates the state just after a city changes hands.
      const cityPos=CITY_MAP.xuchang;
      const end=kind==='owned'?{col:cityPos.q,row:cityPos.r}:field;
      const origin=kind==='same'?field:hexNeighbors(...at(end)).find(p=>
        !isWaterHex(...at(p))&&!HEX_CITY[hkey(...at(p))]&&getHexMoveCost(...at(p),'heavy')<999);
      const lead=army('wei','张辽',6000,{pos:origin,status:'march',hexPath:[end],_apRemaining:1});
      const foe=army(kind==='rebel'?'rebel':'shu','魏延',1300,{pos:end,_apRemaining:0});
      stage(lead,foe);
      doRetreat([foe],[lead],'full');
      rows.push(['pursuit',kind,lead.status,lead.hexPath.length,lead._apRemaining,
        lead.hq===end.col && lead.hr===end.row,!!foe._retreatedThisTurn]);
    }
    return rows;
  });
  console.log(JSON.stringify(rows));
  for(const r of rows){
    const [mode,kind]=r;
    if(mode==='contact')assert.equal(r[2],kind==='ordinary',kind);
    else if(mode==='pursuit'){
      const stops=kind==='field'||kind==='owned';
      assert.deepEqual(r.slice(2),[stops?(kind==='owned'?'garrison':'halt'):'march',stops?0:1,
        1,kind!=='rebel',kind!=='rebel'],kind);
    }else{
      const released=mode==='ai'&&kind==='truce';
      assert.deepEqual(r.slice(2,5),[0,0,2000],mode+'/'+kind);
      assert.ok(r[5]<=2);
      if(released)assert.deepEqual(r.slice(5),[0,'halt']);
    }
  }
});
module.exports={run};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
