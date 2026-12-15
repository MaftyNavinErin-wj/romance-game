'use strict';
const assert=require('node:assert/strict');
const {battleCase}=require('../r20-battle-fixture.cjs');

// Cross independent fire and surprise rolls. Resolve first, then render the serialized result.
const run=battleCase('r128-reports',async page=>{
  const rows=await page.evaluate(()=>{
    const {tile,army,stage,roll}=battleFixture;
    const site=tile('forest',p=>hexNeighbors(p.col,p.row).some(h=>!HEX_CITY[hkey(h.col,h.row)]&&!isWaterHex(h.col,h.row)));
    const near=hexNeighbors(site.col,site.row).find(h=>!HEX_CITY[hkey(h.col,h.row)]&&!isWaterHex(h.col,h.row));
    const result=[];
    for(const mode of ['ambush','raid','assault']){
      for(const fire of [true,false])for(const hit of mode==='assault'?[null]:[true,false]){
        for(const strong of mode==='ambush'?[true,false]:[true]){
          const amb=mode==='ambush';
          const a=army('wei','张辽',strong?16000:700,{pos:site,status:amb?'ambush':'halt'});
          const d=army('shu','赵云',strong?900:15000,{pos:near,status:amb?'march':'camp'});
          stage(a,d);
          const cost=getFireCost('wei'),store=G.factions.wei.res;
          store.gold=cost.gold;
          store.wood=cost.wood;
          const before=[a,d].map(getUnitTroops);
          roll(fire?0:.999,...(hit===null?[]:[hit?0:.999]),.999,.5);
          const r=amb?resolveAmbush([a],[d],'forest',true):resolveCampBattle([a],[d],mode,'营地',true);
          r.node='复验';
          const after=[a,d].map(getUnitTroops);
          _battleReports.push(JSON.parse(JSON.stringify(r)));
          showNextBattleReport();
          const body=document.getElementById('brBody'),text=body.textContent;
          const fireLines=[...body.querySelectorAll('.br-result-row')].filter(el=>el.textContent.includes('火攻')).map(el=>el.textContent);
          const story=body.querySelector('.br-narrative').textContent;
          const missing=/undefined|NaN/.test(text);
          closeBattleModal();closeBattleModal();
          result.push({mode,fire,hit,strong,fireResult:r.fireResult,fireLines,story,missing,
            actualHit:amb?r.ambushHit:r.raidSuccess??null,won:amb?r.ambushWins:r.atkWins,
            losses:before.map((n,i)=>n-after[i]),reported:amb?[r.ambushLost,r.victimLost]:
              [(r.atkLost||0)+(r.atkWins?0:r.pursuitLost),(r.defLost||0)+(r.atkWins?r.pursuitLost:0)],
            clean:[a,d].every(u=>u.squads.every(s=>!Object.hasOwn(s,'_fireDebuff'))),
            spent:[store.gold,store.wood],after,closed:[a,d].map(getUnitTroops)});
        }
      }
    }
    return result;
  });
  assert.equal(rows.length,14);
  for(const r of rows){
    const ctx=JSON.stringify(r);
    assert.equal(r.actualHit,r.hit,ctx);
    assert.equal(r.fireResult?.success,r.fire,ctx);
    assert.equal(r.fireLines.length,1,ctx);
    assert.ok(r.fireLines[0].includes(r.fire?'火势大起':'火攻未能奏效'),ctx);
    assert.ok(!r.missing&&r.clean,ctx);
    assert.deepEqual(r.spent,[0,0],ctx);
    assert.deepEqual(r.losses,r.reported,ctx);
    assert.deepEqual(r.closed,r.after,ctx);
    if(r.mode==='ambush'){
      assert.equal(r.won,r.strong,ctx);
      assert.ok(r.story.includes(r.hit?(r.won?'一举奠定胜局':'反败为胜'):(r.won?'战而胜之':'铩羽而归')),ctx);
    }else if(r.hit===false)assert.match(r.story,/士气-20.*狼狈而退.*营垒安然无恙/,ctx);
    else assert.ok(r.story.includes(r.mode==='raid'?'劫营夜袭得手':'强攻营垒'),ctx);
  }
  console.log('14 report combinations verified');
});
module.exports={run};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
