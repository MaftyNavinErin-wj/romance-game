'use strict';
const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r41-shore-support', async page => {
  const rows = await page.evaluate(async () => {
    const {tile,at,army,stage,roll} = battleFixture;
    const is = (p,t) => !HEX_CITY[hkey(...at(p))] && getTerrainAt(...at(p))===t;
    let land,river;
    const origin = tile('plain',p=>{
      const ns=hexNeighbors(...at(p));
      land=ns.find(q=>is(q,'plain') && (river=ns.find(r=>is(r,'water') && hexDist(...at(q),...at(r))===1)));
      return !!land;
    });
    const neighbor = t => t==='water' ? river : land;
    _playNavalBattleAnim = _playBattleCollisionAnim = async () => {};
    showNextBattleReport = () => {};
    const results=[];
    for(const mode of ['manual','fast','ai','map']) for(const wet of [true,false]) for(const reverse of [false,true]){
      const fac = mode==='ai'?'wu':'wei';
      G.diplo[fac+'-shu'].status = G.diplo['shu-'+fac].status='enemy';
      const lead=army(fac,fac==='wu'?'甘宁':'张辽',4000,{pos:origin});
      const target=army('shu','赵云',6000,{pos:neighbor(wet?'water':'plain')});
      const support=army('shu','魏延',5000,{pos:neighbor(wet?'plain':'water')});
      stage(lead,...(reverse?[support,target]:[target,support]));
      G.factions[fac].res.gold=G.factions[fac].res.wood=5000;
      _aiBattleProcessedThisTurn.clear();
      roll(0.98);
      updateFog(G.playerFac);
      _fastForward=mode==='fast'||mode==='ai';
      if(mode==='map'){
        if(!issueUnitMove(lead,target.hq,target.hr,null,true,target.id)) throw Error('player contact');
        await new Promise(r=>setTimeout(r,160));
      } else if(!aiInitiateBattle(lead,target)) throw Error('failed to engage');
      let ui=null, check=null;
      if(mode==='manual'||mode==='map'){
        ui=document.getElementById('bcLocation').textContent.includes('水战');
        const box=document.getElementById('bcNavalFireCheck');
        check=!!box;
        if(box) box.click();
        await confirmBattle(true);
      } else if(mode==='fast') _showNextBattleConfirm();
      const r=_battleReports[0];
      results.push({mode,wet,reverse,ui,check,count:_battleReports.length,def:r?.defTroops,naval:!!r?.isNaval,fire:!!r?.fireResult});
    }
    return results;
  });
  console.log(JSON.stringify(rows));
  for(const r of rows){
    assert.deepEqual([r.count,r.def,r.naval,r.fire],[1,11000,r.wet,r.wet && ['manual','map'].includes(r.mode)]);
    if(['manual','map'].includes(r.mode)) assert.deepEqual([r.ui,r.check],[r.wet,r.wet]);
  }
});
module.exports = {run};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
