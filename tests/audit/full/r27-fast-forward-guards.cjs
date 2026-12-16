'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r27-fast-forward-guards');
  try {
    await start214ShuDirect(page);
    const checks=await page.evaluate(async()=>{
      const result=[];
      G._pendingPrisoners=[{name:'张辽'}];
      await fastForwardTurns(3);
      result.push([G.turn,_fastForward]);
      G._pendingPrisoners=[];
      const original=performance.now.bind(performance);
      let delay=0;
      performance.now=()=>original()+delay;
      runAI=async()=>{delay=11000;};
      await fastForwardTurns(8);
      result.push([G.turn,_fastForward,document.getElementById('btnTurn').disabled]);
      performance.now=original;
      runAI=async()=>{};
      await fastForwardTurns(1);
      result.push([G.turn,_fastForward]);
      return result;
    });
    assert.deepEqual(checks,[[1,false],[2,false,false],[3,false]]);
    console.log('PASS r27-fast-forward-guards');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
