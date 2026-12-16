'use strict';
const assert = require('node:assert/strict');
const {battleCase} = require('../r20-battle-fixture.cjs');

const run = battleCase('r119-raid-morale', async page=>{
  const rows=await page.evaluate(()=>{
    const {army,at,field,stage,roll}=battleFixture;
    const site=hexNeighbors(...at(field))[0];
    const rows=[];
    const battle=resolveBattle;
    let entered;
    resolveBattle=(a,d,...rest)=>{
      entered=d.map(u=>u.squads[0].morale);
      return battle(a,d,...rest);
    };
    try{
      for(const leader of ['赵云','马谡']){
        const a=army('wei','张辽',6000);
        const d=army('shu',leader,3500,{pos:site,status:'camp'});
        const second=army('shu',leader==='赵云'?'马谡':'赵云',900,{pos:site,status:'camp',morale:18});
        stage(a,d,second);
        roll(.55);
        _showCampBattleConfirm([a],[d,second],'营寨验收');
        const modal=document.getElementById('battleConfirmModal');
        const preview=modal.textContent.match(/守方士气-(\d+)/)?.[1];
        modal.style.display='none';
        roll(.01,.55);
        const report=resolveCampBattle([a],[d,second],'raid','营寨验收',false);
        if(!report.raidSuccess)throw Error('missing raid');
        // A delayed report must keep the original lead officer's penalty.
        d.squads[0].genName=second.squads[0].genName;
        _battleReports.push(JSON.parse(JSON.stringify(report)));
        showNextBattleReport();
        const body=document.getElementById('brBody');
        const detail=body.textContent.match(/守方惩罚士气-(\d+)/)?.[1];
        const story=body.querySelector('.br-narrative').textContent.match(/士卒大乱（士气-(\d+)/)?.[1];
        rows.push({leader,entered,shown:[preview,detail,story].map(Number)});
        closeBattleModal();
      }
    }finally{resolveBattle=battle;}
    return rows;
  });
  console.log(JSON.stringify(rows));
  assert.deepEqual(rows,[
    {leader:'赵云',entered:[55,10],shown:[25,25,25]},
    {leader:'马谡',entered:[50,10],shown:[30,30,30]}
  ]);
});
module.exports={run};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
