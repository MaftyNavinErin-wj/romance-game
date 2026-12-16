'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r28-exit-fallback');
  try {
    await start214ShuDirect(page);
    // A tab opened by the player can refuse window.close. Test the fallback without closing any browser UI.
    const result=await page.evaluate(async()=>{
      const trace=[];
      window.close=()=>trace.push('close');
      window.alert=msg=>trace.push(msg);
      window.confirm=()=>false;
      _exitGame();
      const cancelled=trace.length;
      window.confirm=()=>true;
      _exitGame();
      await new Promise(resolve=>setTimeout(resolve,400));
      return [cancelled,trace];
    });
    assert.deepEqual(result,[0,['close','请手动关闭此标签页。']]);
    console.log('PASS r28-exit-fallback');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
