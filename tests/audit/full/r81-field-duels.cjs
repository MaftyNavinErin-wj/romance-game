'use strict';
const assert = require('node:assert/strict');
const {battleCase} = require('../r20-battle-fixture.cjs');

const run = battleCase('r81-field-duels', async page => {
  const rows = await page.evaluate(async () => {
    const {army,stage,roll,field,at}=battleFixture;
    const ring=hexNeighbors(...at(field));
    const rows=[];
    for(const ai of [false,true]) for(const accepted of [true,false]){
      G.playerFac=G.selFac='wei';
      initGame('214');
      G.diplo['wei-shu'].status=G.diplo['shu-wei'].status='enemy';
      G.autoDuelMode='best';
      _aiBattleProcessedThisTurn.clear();
      _currentBattleReport=_currentBattleConfirm=null;
      _pendingBattleConfirms.length=0;
      const own=[army('wei','张辽',3000),army('wei','许褚',3000,{pos:ring[1]})];
      const foe=[army('shu','张飞',3100,{pos:ring[0]}),army('shu','魏延',3100,{pos:ring[5]})];
      stage(...own,...foe);
      roll(ai ? .001 : .999);
      if(!aiInitiateBattle(foe[0],own[0])) throw Error('missing named contact');
      const confirm = _currentBattleConfirm;
      const pre=confirm._aiPreDuel?.challengerName || null;
      if(!ai) document.getElementById('duelBtn_张辽').click();
      const read=side=>side.map(u=>[u.squads[0].genName,u.squads[0].morale]);
      const before=[read(own),read(foe)];
      const resolve=_resolveBattleEngagement;
      const calls=[],preludes=[];
      _playDuelPreludeAnim=async d=>{preludes.push([d.atkName,d.defName]);};
      _playBattleCollisionAnim=async()=>{};
      _resolveBattleEngagement=(a,d,node,duel,...rest)=>{
        calls.push({names:[duel?.atkName||duel?.challengerName,duel?.defName||duel?.refuserName],
          accepted:duel?.accepted,after:[read(own),read(foe)]});
        return resolve(a,d,node,duel,...rest);
      };
      roll(accepted ? .01 : .99, .65);
      document.getElementById('bcBtnFight').click();
      await new Promise(r=>setTimeout(r,0));
      _resolveBattleEngagement=resolve;
      const report = _currentBattleReport ?? _battleReports[0];
      rows.push({ai,accepted,pre,before,calls,preludes,selection:_duelChallenger,report:report?.activeDuel?.accepted});
    }
    return rows;
  });
  for(const row of rows){
    const info=JSON.stringify(row);
    assert.equal(row.selection,null,info);
    const names=row.ai?['张飞','许褚']:['张辽','张飞'];
    assert.equal(row.pre,row.ai?'张飞':null,info);
    assert.equal(row.calls.length,1,info);
    assert.deepEqual(row.calls[0].names,names,info);
    assert.equal(row.calls[0].accepted,row.accepted,info);
    assert.deepEqual(row.preludes,row.accepted?[names]:[],info);
    assert.equal(row.report,row.accepted,info);
    if(!row.accepted) assert.deepEqual(row.calls[0].after,row.before.map((side,i)=>
      side.map(([name,m])=>[name,m+(Number(row.ai)===i?5:-5)])),info);
  }
});
module.exports={run};
