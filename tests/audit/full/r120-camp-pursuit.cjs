'use strict';
const assert=require('node:assert/strict');
const {battleCase}=require('../r20-battle-fixture.cjs');

const run=battleCase('r120-camp-pursuit',async page=>{
  const rows=await page.evaluate(()=>{
    const {army,at,field,stage,roll}=battleFixture;
    const site=hexNeighbors(...at(field))[0];
    const rows=[];
    for(const [mode,atk,def,draw] of [
      ['assault',6000,3500,.55],['assault',2400,5900,.55],
      ['raid',2400,5900,.01],['raid',1200,8000,.01],['raid',6000,3500,.99],
      ['raid',1,3500,.99],['assault',50,9000,.55]
    ]){
      const a=army('wei','张辽',atk,{_apRemaining:6});
      const d=army('shu','马谡',def,{pos:site,status:'camp'});
      const multi=mode==='raid' && draw===.99 && atk>1;
      const allies=multi?[a,army('wei','曹仁',1800,{_apRemaining:4})]:[a];
      stage(...allies,d);
      const troops=()=>[allies.reduce((n,u)=>n+getUnitTroops(u),0),getUnitTroops(d)];
      const before=troops();
      roll(draw,.55);
      const report=resolveCampBattle(allies,[d],mode,'营寨',false);
      const after=troops();
      const spent=before.map((n,i)=>n-after[i]);
      const main=[report.atkLost??0,report.defLost??0];
      const loser=report.atkWins?1:0;
      const chase=spent[loser]-main[loser];
      _battleReports.push(JSON.parse(JSON.stringify(report)));
      showNextBattleReport();
      const detail=[...document.querySelectorAll('#brBody .br-result-row')].map(el=>el.textContent.replace(/,/g,''));
      const story=document.querySelector('#brBody .br-narrative').textContent.replace(/,/g,'');
      closeBattleModal();
      closeBattleModal();
      rows.push({mode,atk,loser,chase,spent,main,after,closed:troops(),removed:!G.units.includes(a),
        reported:report.pursuitLost,detail:detail.filter(t=>t.includes('追击')),story,
        raid:report.raidSuccess});
    }
    return rows;
  });
  console.log(JSON.stringify(rows.map(({mode,atk,loser,chase,detail})=>[mode,atk,loser,chase,detail])));
  assert.deepEqual(rows.map(r=>r.loser),[1,0,1,0,0,0,0]);
  assert.deepEqual(rows.filter(r=>r.mode==='raid').map(r=>r.raid),[true,true,false,false]);
  assert.deepEqual(rows.map(r=>r.chase>0),[true,true,true,true,true,true,false]);
  assert.ok(rows[5].removed&&rows[5].chase===1);
  for(const r of rows){
    assert.deepEqual(r.closed,r.after);
    assert.equal(r.spent[1-r.loser],r.main[1-r.loser]);
    assert.equal(r.reported,r.chase);
    assert.deepEqual(r.detail,r.chase?[(r.loser?'守':'攻')+'方遭追击-'+r.chase+'兵']:[]);
    if(r.raid!==false){
      assert.ok(r.story.includes('自损'+r.spent[1-r.loser]+'人'),r.story);
      assert.ok(r.story.includes('歼敌'+r.spent[r.loser]+'人'),r.story);
    }
  }
});
module.exports={run};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
