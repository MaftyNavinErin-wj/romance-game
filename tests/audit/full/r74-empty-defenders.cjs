'use strict';
const {auditEvent}=require('../event-branches.cjs');
const {launchGame}=require('../../visual_common');
function run(launch=launchGame){
  return auditEvent('r74-empty-defenders',launch,async()=>{
    const {init,assert}=eventAudit;
    const results=[];
    for(const fast of [false,true]) for(const militia of [500,0]){
      init();
      _playSiegeBattleAnim=async()=>{};
      Math.random=()=>0.99;
      G.diplo['wei-shu'].status=G.diplo['shu-wei'].status='enemy';
      const city=Object.assign(G.cities.shangyong,{fac:'shu',garrison:militia,siegeDecay:0});
      const {q,r}=CITY_MAP[city.id];
      const front=hexNeighbors(q,r).find(p=>!HEX_CITY[hkey(p.col,p.row)] && !isWaterHex(p.col,p.row) &&
        getHexMoveCost(p.col,p.row,'heavy')<999);
      const make=(fac,spawnCityId,genName,troops)=>createUnit({fac,spawnCityId,
        squads:[{genName,troops,maxTroops:troops,type:'heavy',morale:85}]});
      const lead=Object.assign(make('wei','xuchang','张辽',6500),{status:'siege',siegeTarget:city.id,
        hq:front.col,hr:front.row,_siegeTurnCount:2,mobilizingTurns:0});
      const far=make('shu','chengdu','赵云',3000);
      const ally=make('wei','xuchang','曹仁',3000);
      G.units=[far,lead,ally];
      const stats=u=>[u.exp,u.level,G.genStatExp[u.squads[0].genName]?.com||0,G.genMerit?.[u.squads[0].genName]||0];
      _fastForward=fast;
      launchSiegeAttack(lead.id);
      if(!fast) await confirmSiegeBattle(true);
      const report=_battleReports[0];
      assert([report?.type,report?.atkWins,report?._defUnitIds,report?._atkUnitIds,city.fac],
        ['siege',true,militia?['_garrison_shangyong']:[],[lead.id],'wei'],'actual assault and report');
      const before=[stats(far),stats(ally)], leadBefore=stats(lead);
      showNextBattleReport();
      if(!fast) closeBattleModal();
      const after=[stats(far),stats(ally)];
      const participant=stats(lead);
      assert(JSON.stringify(participant)!==JSON.stringify(leadBefore),true,'participant rewarded');
      if(!fast) closeBattleModal();
      else showNextBattleReport();
      assert(stats(lead),participant,'no repeat experience');
      results.push({before,after,fast,militia});
      // A legacy report lacking IDs retains its old faction-wide fallback.
      const legacy={...report};
      delete legacy._defUnitIds;
      applyBattleExp(legacy);
      assert(JSON.stringify(stats(far))!==JSON.stringify(after[0]),true,'legacy fallback');
    }
    console.log(JSON.stringify(results));
    for(const row of results) assert(row.after,row.before,'nonparticipants '+JSON.stringify(row));
  });
}
module.exports={run};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
