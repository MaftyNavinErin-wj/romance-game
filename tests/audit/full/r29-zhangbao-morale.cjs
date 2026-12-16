'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r29-zhangbao-morale');
  try {
    await start214ShuDirect(page);
    const data=await page.evaluate(()=>{
      const unit=(fac,names)=>createUnit({fac,spawnCityId:fac==='wei'?'xuchang':'chengdu',
        squads:names.map((genName,i)=>({genName,type:'heavy',troops:1800,maxTroops:1800,morale:i?12:80}))});
      const player=unit('shu',['张苞']),opponent=unit('wei',[null,null]);
      G.units=[player,opponent];
      const before=[];
      tryPassiveDuel=()=>null;
      const old=calcUnitATK;
      calcUnitATK=(u,...args)=>{
        if(u===opponent)before.push(u.squads.map(s=>s.morale));
        return old(u,...args);
      };
      Math.random=()=>0.5;
      const report=resolveBattle([player],[opponent],'plain');
      return [before,report.skillLogs?.filter(s=>s.name==='喝阵').length];
    });
    console.log(data);
    assert.equal(data[1],1);
    assert.ok(data[0].some(([a,b])=>a===75&&b===10));
    console.log('PASS r29-zhangbao-morale');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
