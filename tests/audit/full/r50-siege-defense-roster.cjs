'use strict';
const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');
const run = battleCase('r50-siege-defense-roster',async page=>{
  const rows = await page.evaluate(async()=>{
    const {army,stage,at,roll}=battleFixture;
    _playSiegeBattleAnim = _playBattleCollisionAnim = async()=>{};
    showNextBattleReport=()=>{};
    const city=G.cities.shangyong;
    const {q:col,r:row}=CITY_MAP[city.id];
    const stand=p=>!HEX_CITY[hkey(...at(p))] && !isWaterHex(...at(p)) && getHexMoveCost(...at(p),'heavy')<999;
    const front=hexNeighbors(col,row).find(stand);
    const wing=hexNeighbors(...at(front)).find(p=>stand(p)&&hexDist(...at(p),col,row)===2);
    const rows=[];
    for (const named of [false,true]) for(const choice of ['fast','defend','sortie']) for(const change of ['none','retreated','removed','empty','all-gone']){
      _aiBattleProcessedThisTurn.clear();
      const guard=army('wei','张辽',12000,{pos:{col,row},status:'garrison'});
      const lead=army('shu','赵云',3200,{pos:front});
      const other=army('shu','魏延',1600,{pos:wing});
      stage(guard,lead,other);
      Object.assign(city,{fac:'wei',garrison:2500,morale:80,siegeDecay:0});
      roll(0.99);
      _fastForward=true;
      if(!aiInitiateBattle(lead,named?guard:null))throw Error('not initiated');
      const pending=_pendingBattleConfirms[0];
      if(!pending?.siegeBattle || !pending.enemySide.includes(other))throw Error('expected siege with support');
      if(change==='removed')G.units=G.units.filter(u=>u!==other);
      if(change==='retreated')other._retreatedThisTurn=true;
      if(change==='empty')other.squads[0].troops=0;
      if(change==='all-gone')G.units=[guard];
      _fastForward=choice==='fast';
      _showNextBattleConfirm();
      const preview=_currentBattleConfirm?.enemySide.includes(other);
      if(!_fastForward && _currentBattleConfirm) await confirmSiegeDefend(choice);
      const report=_battleReports[0];
      rows.push({named,choice,change,preview,closed:!_currentBattleConfirm && !_pendingBattleConfirms.length,type:report?.type,count:_battleReports.length,
        joined:report?._atkUnitIds?.includes(other.id),troops:report?.atkTroops});
    }
    return rows;
  });
  for(const r of rows)console.log(JSON.stringify(r));
  for(const r of rows){
    assert.equal(r.closed,true);
    if(r.change==='all-gone'){
      assert.equal(r.preview,undefined);
      assert.equal(r.count,0);
      continue;
    }
    const joined=r.change==='none';
    if(r.choice!=='fast')assert.equal(r.preview,joined);
    assert.deepEqual([r.type,r.count,r.joined,r.troops],[r.choice==='sortie'?'battle':'siege',1,joined,joined?4800:3200]);
  }
});
module.exports={run};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
