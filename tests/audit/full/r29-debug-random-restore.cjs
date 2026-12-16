'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r29-debug-random-restore');
  try {
    await start214ShuDirect(page);
    await page.goto(page.url()+'#debug');
    await page.reload({waitUntil:'domcontentloaded'});
    await start214ShuDirect(page);
    await page.waitForFunction(()=>window._debug?.ready);
    const results=await page.evaluate(()=>{
      const get=id=>document.getElementById('_dbg_ev_'+id);
      const def=EVENT_DEFS.find(d=>d.id==='supply_crisis');
      const rng=Math.random;
      let paid=0,skipped=0;
      // A rare event with a disabled AI choice, using the existing debug selector.
      def.condition=()=>Math.random()<0.02?{}:null;
      def.aiChoose=()=>0;
      def.choices=()=>[{disabled:true,effect:()=>skipped++},{effect:()=>paid++}];
      get('fac').value='wei';get('id').value=def.id;get('luck').checked=true;
      get('diag').click();
      const pristine=Math.random===rng && !paid && !skipped;
      get('fire').click();
      return [pristine,Math.random===rng,paid,skipped,!!G._pendingEvent];
    });
    assert.deepEqual(results,[true,true,1,0,false]);
    console.log('PASS r29-debug-random-restore');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
