'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r28-debug-retry');
  try {
    await start214ShuDirect(page);
    await page.goto(page.url()+'#debug');
    await page.addInitScript(()=>{
      const now=Date.now;
      let offset=0;
      Date.now=()=>now()+offset;
      window.jump=()=>{offset+=20000;};
    });
    await page.reload({waitUntil:'domcontentloaded'});
    await page.evaluate(()=>window.jump());
    await page.waitForFunction(()=>document.getElementById('_dbg_corner')?.textContent.includes('待开局'));
    await start214ShuDirect(page);
    await page.locator('#_dbg_corner').click();
    await page.waitForFunction(()=>window._debug.ready);
    assert.equal(await page.locator('#_dbg_corner').count(),1);
    const result=await page.evaluate(()=>{
      const get=id=>document.getElementById('_dbg_ev_'+id);
      const rng=Math.random;
      const u=G.units.find(u=>u.fac==='wei');
      u._noSupplyTurns=1;
      u.squads[0].morale=60;
      get('fac').value='wei';
      get('id').value='supply_crisis';
      get('luck').checked=true;
      get('diag').click();
      const diag=get('diag_box').textContent;
      get('fire').click();
      return [diag.includes('100/100'),rng===Math.random,!!G._pendingEvent,u._extraRations||0,u.squads[0].morale];
    });
    console.log(result);
    assert.deepEqual(result,[true,true,false,0,70]);
    console.log('PASS r28-debug-retry');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
