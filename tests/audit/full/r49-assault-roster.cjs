'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r49-assault-roster', async page => {
  const rows = await page.evaluate(async () => {
    const { army, stage, roll, at } = window.battleFixture;
    const city = G.cities.shangyong;
    const {q:col,r:row} = CITY_MAP[city.id];
    const spots = Object.keys(HEX_TERRAIN).map(hparse).filter(p =>
      !HEX_CITY[hkey(...at(p))] && !isWaterHex(...at(p)) && getHexMoveCost(...at(p),'heavy') < 999);
    const ring = n => spots.filter(p => hexDist(col,row,...at(p)) === n);
    const [front,flank] = ring(1);
    const results=[];
    _playSiegeBattleAnim=async()=>{};
    showNextBattleReport=()=>{};
    const player=G.playerFac;
    for (const mode of ['ai','arrival','launch']) for (const kind of ['adjacent','two','three','march','camp','withdrawn','empty']){
      G.playerFac=mode==='ai'?'wu':player;
      G.diplo['wei-shu'].status=G.diplo['shu-wei'].status='enemy';
      Object.assign(city,{fac:'shu',garrison:3000,siegeDecay:0.8});
      const lead=army('wei','张辽',3200,{pos:front,status:'siege',siegeTarget:city.id,_siegeTurnCount:2});
      const pos = kind==='three'?ring(3)[0]:kind==='two'?ring(2)[0]:flank;
      const support=army('wei','曹仁',kind==='empty'?0:1600,{pos,
        status:['march','camp'].includes(kind)?kind:'halt',_retreatedThisTurn:kind==='withdrawn'});
      const guard=army('shu','赵云',20000,{pos:{col,row},status:'garrison'});
      stage(lead,support,guard);
      roll(0.98);
      _fastForward=mode!=='arrival';
      let preview=null;
      if (mode==='ai') aiDoSiege('wei');
      if (mode==='launch') launchSiegeAttack(lead.id);
      if (mode==='arrival') {
        _pendingSiegeArrival={unitId:lead.id,cityId:city.id};
        if(!_checkSiegeArrival())throw Error('no arrival');
        const modal=document.getElementById('siegeArrivalModal');
        preview=modal._ctx.attackers.map(u=>u.id);
        await _siegeArrivalChoice('attack',modal);
      }
      const r=_battleReports[0];
      results.push({mode,kind,lead:lead.id,support:support.id,preview,count:_battleReports.length,
        report:r?.type,roster:r?._atkUnitIds,troops:r?.atkTroops});
    }
    G.playerFac=player;
    return results;
  });
  console.log(JSON.stringify(rows));
  for(const r of rows){
    const include=['adjacent','two'].includes(r.kind);
    const expected=include?[r.lead,r.support]:[r.lead];
    assert.deepEqual([r.count,r.report,r.troops,r.roster],[1,'siege',include?4800:3200,expected],r.mode+'/'+r.kind);
    if(r.preview)assert.deepEqual(r.preview,expected);
  }
});
module.exports = { run };
if(require.main === module)run().catch(error => { console.error(error); process.exitCode=1; });
