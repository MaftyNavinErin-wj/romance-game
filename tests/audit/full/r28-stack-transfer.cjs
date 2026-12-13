'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r28-stack-transfer');
  try {
    await start214ShuDirect(page);
    const state=await page.evaluate(()=>{
      const [a,b]=G.units.filter(u=>u.fac==='shu');
      const enemy=G.units.find(u=>u.fac==='wei');
      const clicked=[];
      issueUnitMove=(u,q,r,city,attack)=>clicked.push([u.id,q,r,attack]);
      function pick(stack,i){
        showStackPicker({clientX:innerWidth-2,clientY:innerHeight-3},stack);
        document.querySelectorAll('#stackPicker .sp-row')[i].click();
      }
      G.selUnitId=a.id;
      pick([a,b],1);
      const switched=G.selUnitId===b.id;
      pick([enemy,b],0);
      const targeted=JSON.stringify(clicked)===JSON.stringify([[b.id,enemy.hq,enemy.hr,true]]);
      pick([a,b],1);
      showStackPicker({clientX:50,clientY:50},[enemy,b]);
      G.units=G.units.filter(u=>u!==enemy);
      document.querySelector('#stackPicker .sp-row').click();
      return [switched,targeted,G.selUnitId,_stackPickerOpen,clicked.length];
    });
    assert.deepEqual(state,[true,true,null,false,1]);
    console.log('PASS r28-stack-transfer');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
